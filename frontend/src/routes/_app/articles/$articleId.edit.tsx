import { useQueryClient } from "@tanstack/react-query";
import {
  createFileRoute,
  useNavigate,
  useRouteContext,
} from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import {
  getGetArticleV1QueryKey,
  getListArticlesV1QueryKey,
  useGetArticleV1,
  useUpdateArticleV1,
} from "@/api/generated/default/default";
import type { ArticleDTO } from "@/api/generated/schemas";
import LoadingSpinner from "@/components/LoadingSpinner";
import NoPermission from "@/components/NoPermission";
import { ButtonLink } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useAuthorize } from "@/hooks/useAuthorize";
import { apiErrorMessage } from "@/lib/api-error";
import ArticleForm, { type ArticleFormValues } from "./-components/ArticleForm";

export const Route = createFileRoute("/_app/articles/$articleId/edit")({
  component: ArticleEditPage,
});

function ArticleEditPage() {
  const { articleId } = Route.useParams();
  const normalizedArticleId = /^\d+$/.test(articleId)
    ? String(Number(articleId))
    : articleId;

  const { data, isLoading, isError } = useGetArticleV1(normalizedArticleId);
  const article = data?.data;

  if (isLoading) {
    return <LoadingSpinner />;
  }

  if (isError || !article) {
    return (
      <div className="p-6 text-center space-y-4">
        <p className="text-destructive">記事の読み込みに失敗しました。</p>
        <ButtonLink variant="outline" to="/articles">
          一覧に戻る
        </ButtonLink>
      </div>
    );
  }

  return <ArticleEditForm article={article} />;
}

function ArticleEditForm({ article }: { article: ArticleDTO }) {
  const { session } = useRouteContext({ from: "/_app" });
  const queryClient = useQueryClient();
  const updateArticle = useUpdateArticleV1();
  const navigate = useNavigate();
  const articleId = article.id.toString();
  const { isAllowed, isLoading: isLoadingPermission } = useAuthorize({
    type: "UpdateArticle",
    allowOthers: article.userId !== session.user.id,
  });

  const initialValues: ArticleFormValues = {
    title: article.title,
    description: article.description,
    body: article.body,
    tagList: article.tagList.map((t) => t.name).join(", "),
  };

  const handleSubmit = async (values: ArticleFormValues) => {
    try {
      const tagList = values.tagList
        ? values.tagList
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
        : [];

      await updateArticle.mutateAsync({
        id: article.id.toString(),
        data: {
          title: values.title,
          description: values.description,
          body: values.body,
          tagList,
        },
      });

      void Promise.all([
        queryClient.invalidateQueries({
          queryKey: getListArticlesV1QueryKey(),
        }),
        queryClient.invalidateQueries({
          queryKey: getGetArticleV1QueryKey(articleId),
        }),
      ]);

      await navigate({
        to: "/articles/$articleId",
        params: { articleId: article.id.toString() },
      });
    } catch (error) {
      toast.add({
        type: "error",
        title: apiErrorMessage(error, "記事を保存できませんでした。"),
      });
    }
  };

  if (isLoadingPermission) {
    return <LoadingSpinner />;
  }

  if (!isAllowed) {
    const isEditSelfAllowed = session.permissions.some(
      (p) => p.type === "UpdateArticle" && !p.allowOthers,
    );
    return (
      <NoPermission
        className={"rounded-none"}
        errorMessage={
          isEditSelfAllowed
            ? "自分の記事のみ編集できます。"
            : "編集権限がありません。"
        }
      />
    );
  }

  return (
    <div className="container mx-auto p-6 max-w-2xl space-y-6">
      <ButtonLink
        variant="ghost"
        size="sm"
        className="-ml-2 text-muted-foreground hover:text-foreground"
        to="/articles/$articleId"
        params={{ articleId }}
      >
        <ArrowLeft className="mr-2 h-4 w-4" />
        詳細に戻る
      </ButtonLink>

      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">記事の編集</h1>
        <p className="text-muted-foreground">
          記事の内容を更新して、最新の状態に保ちましょう。
        </p>
      </div>

      <div className="border rounded-lg p-6 bg-card shadow-sm">
        <ArticleForm
          initialValues={initialValues}
          onSubmit={handleSubmit}
          isSubmitting={updateArticle.isPending}
          submitLabel="更新を保存する"
        />
      </div>
    </div>
  );
}
