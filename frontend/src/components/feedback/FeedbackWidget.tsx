import { CircleCheck, ImageIcon, MessageSquarePlus, X } from "lucide-react";
import {
  type ClipboardEvent,
  type FormEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useSubmitFeedbackV1 } from "@/api/generated/default/default";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { compressImage, MAX_IMAGES } from "./compressImage";
import { pageLabel, readPageContext } from "./context";
import { readFeedbackDraft, writeFeedbackDraft } from "./draft";
import { feedbackErrorText } from "./feedbackError";

type Attachment = {
  id: string;
  blob: Blob;
  previewUrl: string;
};

export default function FeedbackWidget() {
  const memoId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const attachmentsRef = useRef<Attachment[]>([]);
  const compressionJobs = useRef(0);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(() => readFeedbackDraft());
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [compressing, setCompressing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState(false);
  const [context, setContext] = useState(readPageContext);

  attachmentsRef.current = attachments;

  useEffect(() => {
    if (open) setContext(readPageContext());
  }, [open]);

  useEffect(() => {
    if (!confirmation) return;
    const timer = window.setTimeout(() => setConfirmation(false), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmation]);

  useEffect(() => {
    return () => {
      for (const item of attachmentsRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  const mutation = useSubmitFeedbackV1();

  function updateText(value: string) {
    setText(value);
    writeFeedbackDraft(value);
    if (error) setError(null);
  }

  async function addFiles(files: File[]) {
    if (mutation.isPending || files.length === 0) return;
    const room = MAX_IMAGES - attachmentsRef.current.length;
    if (room <= 0) {
      setError("画像は4枚までです");
      return;
    }
    const accepted = files.slice(0, room);
    if (files.length > room) setError("画像は4枚までです");
    compressionJobs.current += 1;
    setCompressing(true);
    try {
      for (const file of accepted) {
        if (attachmentsRef.current.length >= MAX_IMAGES) break;
        const blob = await compressImage(file);
        const previewUrl = URL.createObjectURL(blob);
        const next = { id: crypto.randomUUID(), blob, previewUrl };
        setAttachments((current) => {
          if (current.length >= MAX_IMAGES) {
            URL.revokeObjectURL(previewUrl);
            return current;
          }
          const updated = [...current, next];
          attachmentsRef.current = updated;
          return updated;
        });
      }
    } catch {
      setError("画像を圧縮できませんでした。別の画像で試してください。");
    } finally {
      compressionJobs.current -= 1;
      if (compressionJobs.current === 0) setCompressing(false);
    }
  }

  function removeAttachment(id: string) {
    setAttachments((current) => {
      const target = current.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      const updated = current.filter((item) => item.id !== id);
      attachmentsRef.current = updated;
      return updated;
    });
  }

  function onPaste(event: ClipboardEvent<HTMLFormElement>) {
    if (mutation.isPending) return;
    const files: File[] = [];
    for (const item of event.clipboardData.items) {
      if (item.kind !== "file" || !item.type.startsWith("image/")) continue;
      const file = item.getAsFile();
      if (file) files.push(file);
    }
    if (files.length === 0) return;
    event.preventDefault();
    void addFiles(files);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const note = text.trim();
    if (!note || compressing || mutation.isPending) return;
    setError(null);
    const page = readPageContext();
    const sentAttachments = attachmentsRef.current;
    const sentIds = new Set(sentAttachments.map((item) => item.id));
    try {
      await mutation.mutateAsync({
        data: {
          metadata: { ...page, text: note },
          images: sentAttachments.map((item) => item.blob),
        },
      });
      setAttachments((current) => {
        const kept: Attachment[] = [];
        for (const item of current) {
          if (sentIds.has(item.id)) URL.revokeObjectURL(item.previewUrl);
          else kept.push(item);
        }
        attachmentsRef.current = kept;
        return kept;
      });
      let remaining = "";
      setText((current) => {
        remaining = current.trim() === note ? "" : current;
        return remaining;
      });
      writeFeedbackDraft(remaining);
      setOpen(false);
      setConfirmation(true);
    } catch (caught) {
      setError(feedbackErrorText(caught));
    }
  }

  const canSend = text.trim().length > 0 && !compressing && !mutation.isPending;

  return (
    <div className="pointer-events-none fixed right-6 bottom-6 z-50 flex flex-col items-end gap-3">
      {confirmation ? (
        <div
          role="status"
          className="pointer-events-auto flex w-80 items-start gap-2.5 rounded-lg border bg-popover px-3.5 py-3 text-sm text-popover-foreground shadow-lg"
        >
          <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" />
          <p>送信しました。ありがとうございます！</p>
        </div>
      ) : null}
      <Popover
        modal={false}
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) setConfirmation(false);
        }}
      >
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="outline"
              shape="round"
              className="pointer-events-auto h-10 bg-background px-3.5 shadow-lg"
            >
              <MessageSquarePlus />
              気になる点をメモ
            </Button>
          }
        />
        <PopoverContent
          side="top"
          align="end"
          sideOffset={12}
          className="w-96 max-w-[calc(100vw-3rem)] gap-0 p-0"
        >
          <form
            aria-label="気になる点をメモ"
            className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto p-4"
            onSubmit={onSubmit}
            onPaste={onPaste}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">気になる点をメモ</h2>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="閉じる"
                onClick={() => setOpen(false)}
              >
                <X />
              </Button>
            </div>

            <div className="rounded-md bg-muted px-2.5 py-1.5 text-xs leading-relaxed text-muted-foreground">
              このページについて:{" "}
              <span className="text-foreground/80">
                {pageLabel(context.pageUrl)}
              </span>
              <br />
              {context.viewport.width}×{context.viewport.height} · スクロール Y:{" "}
              {context.scroll.y}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor={memoId}>
                メモ
                <span className="text-destructive" aria-hidden="true">
                  *
                </span>
              </Label>
              <Textarea
                id={memoId}
                name="memo"
                required
                disabled={mutation.isPending}
                value={text}
                placeholder="気になったこと、直してほしいことを書いてください"
                className="min-h-24 text-sm"
                onChange={(event) => updateText(event.target.value)}
              />
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={
                  attachments.length >= MAX_IMAGES ||
                  compressing ||
                  mutation.isPending
                }
                onClick={() => fileRef.current?.click()}
              >
                <ImageIcon />
                画像を添付
              </Button>
              <span className="min-w-0 flex-1 text-xs text-muted-foreground">
                Ctrl+V で貼り付けもできます
              </span>
              <span className="text-xs text-muted-foreground tabular-nums">
                {attachments.length}/{MAX_IMAGES}
              </span>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/*"
                multiple
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(event) => {
                  const list = event.target.files;
                  if (list && list.length > 0) void addFiles(Array.from(list));
                  event.target.value = "";
                }}
              />
            </div>

            {attachments.length > 0 ? (
              <ul className="flex flex-wrap gap-2">
                {attachments.map((item, index) => (
                  <li
                    key={item.id}
                    className="relative size-16 overflow-hidden rounded-md border bg-muted"
                  >
                    <img
                      src={item.previewUrl}
                      alt={`添付画像 ${index + 1}`}
                      className="size-full object-cover"
                    />
                    <button
                      type="button"
                      aria-label={`添付画像 ${index + 1} を削除`}
                      className="absolute top-0.5 right-0.5 grid size-4 place-items-center rounded-full bg-foreground/80 text-background disabled:opacity-50"
                      disabled={mutation.isPending}
                      onClick={() => removeAttachment(item.id)}
                    >
                      <X className="size-2.5" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            {attachments.length > 0 || compressing ? (
              <p className="text-xs text-muted-foreground">
                {compressing
                  ? "画像を圧縮しています…"
                  : "画像は自動で圧縮されます"}
              </p>
            ) : null}

            {error ? (
              <p
                role="alert"
                className="text-sm whitespace-pre-line text-destructive"
              >
                {error}
              </p>
            ) : null}

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setOpen(false)}
              >
                キャンセル
              </Button>
              <Button type="submit" size="sm" disabled={!canSend}>
                {mutation.isPending ? "送信中…" : "送信"}
              </Button>
            </div>
          </form>
        </PopoverContent>
      </Popover>
    </div>
  );
}
