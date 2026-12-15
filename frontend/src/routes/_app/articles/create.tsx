import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import {
  getListArticlesV1QueryKey,
  useCreateArticleV1,
} from "@/api/generated/default/default";
import LoadingSpinner from "@/components/LoadingSpinner";
import NoPermission from "@/components/NoPermission";
import { ButtonLink } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useAuthorize } from "@/hooks/useAuthorize";
import { apiErrorMessage } from "@/lib/api-error";
import ArticleForm, { type ArticleFormValues } from "./-components/ArticleForm";

export const Route = createFileRoute("/_app/articles/create")({
  component: ArticleCreatePage,
});

function ArticleCreatePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const createArticle = useCreateArticleV1();
  const { isAllowed, isLoading } = useAuthorize({ type: "CreateArticle" });

  if (isLoading) {
    return <LoadingSpinner />;
  }

  if (!isAllowed) {
    return <NoPermission />;
  }

  const handleSubmit = async (values: ArticleFormValues) => {
    try {
      const tagList = values.tagList
        ? values.tagList
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
        : [];

      const response = await createArticle.mutateAsync({
        data: {
          title: values.title,
          description: values.description,
          body: values.body,
          tagList,
        },
      });

      if (response.status === 201 || response.status === 200) {
        await queryClient.invalidateQueries({
          queryKey: getListArticlesV1QueryKey(),
        });
        await navigate({ to: "/articles" });
      }
    } catch (error) {
      toast.add({
        type: "error",
        title: apiErrorMessage(error, "記事を作成できませんでした。"),
      });
    }
  };

  return (
    <div className="container mx-auto p-6 max-w-2xl space-y-6">
      <ButtonLink
        variant="ghost"
        size="sm"
        className="-ml-2 text-muted-foreground hover:text-foreground"
        to="/articles"
      >
        <ArrowLeft className="mr-2 h-4 w-4" />
        一覧に戻る
      </ButtonLink>

      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">記事の作成</h1>
        <p className="text-muted-foreground">
          新しく素晴らしい記事を共有しましょう。
        </p>
      </div>

      <div className="border rounded-lg p-6 bg-card shadow-sm">
        <ArticleForm
          onSubmit={handleSubmit}
          isSubmitting={createArticle.isPending}
          submitLabel="記事を投稿する"
        />
      </div>
    </div>
  );
}
