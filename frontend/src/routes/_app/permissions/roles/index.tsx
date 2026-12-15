import { keepPreviousData, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Check, Info, Loader2, Plus, Search, Shield, X } from "lucide-react";
import { useState } from "react";
import {
  getGetRolesV1QueryKey,
  getGetUsersV1QueryKey,
  useDeleteRoleV1,
  useGetRolesV1,
} from "@/api/generated/default/default";
import type { RoleDTO } from "@/api/generated/schemas/roleDTO";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ROLE_OPTIONS_LIMIT } from "@/lib/role-options";
import { selfQueryOptions } from "@/lib/self";
import { notificationToastClass } from "@/lib/theme-tokens";
import { cn } from "@/lib/utils";
import { queryClient as rootQueryClient } from "@/routes/__root";
import { Route as rolesLayoutRoute } from "../roles";
import { DeleteRoleDialog } from "./-components/DeleteRoleDialog";
import { RoleCard } from "./-components/RoleCard";

export const Route = createFileRoute("/_app/permissions/roles/")({
  component: RolesPage,
});

function RolesPage() {
  const { page, limit } = rolesLayoutRoute.useSearch();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [search, setSearch] = useState("");
  const q = search.trim();

  // 検索はページングより前にサーバー側で行う（取得済みの 1 ページだけを絞り込まない）
  const { data: rolesResponse, isLoading } = useGetRolesV1(
    {
      limit: limit.toString(),
      offset: ((page - 1) * limit).toString(),
      ...(q ? { q } : {}),
    },
    // 検索やページ切り替えのたびに一覧が読み込み表示に戻らないよう、前の結果を表示したまま取得する
    { query: { placeholderData: keepPreviousData } },
  );
  const roles = rolesResponse?.data || [];
  // 削除時の移行先候補は、表示中のページではなく全ロールから選べるようにする
  const { data: allRolesResponse } = useGetRolesV1({
    limit: ROLE_OPTIONS_LIMIT,
    offset: "0",
  });
  const allRoles = allRolesResponse?.data || [];
  const goToPage = (nextPage: number) => {
    navigate({
      to: "/permissions/roles",
      search: { page: nextPage, limit },
    }).then();
  };

  const deleteRoleMutation = useDeleteRoleV1();
  const isDeleting = deleteRoleMutation.isPending;

  const [roleToDelete, setRoleToDelete] = useState<RoleDTO | null>(null);

  const [notification, setNotification] = useState<{
    message: string;
    type: "success" | "info" | "error";
  } | null>(null);

  const showNotification = (
    message: string,
    type: "success" | "info" | "error" = "success",
  ) => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 4000);
  };

  const handleOpenCreate = () => {
    navigate({ to: "/permissions/roles/create" }).then();
  };

  const handleOpenEdit = (role: RoleDTO) => {
    navigate({
      to: "/permissions/roles/$roleId/edit",
      params: { roleId: String(role.id) },
    }).then();
  };

  const executeDelete = async (fallbackRoleId: string) => {
    if (!roleToDelete) return;

    try {
      await deleteRoleMutation.mutateAsync({
        id: String(roleToDelete.id),
        params: { fallbackRoleId },
      });

      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: getGetRolesV1QueryKey(),
        }),
        queryClient.invalidateQueries({
          queryKey: getGetUsersV1QueryKey(),
        }),
        queryClient.invalidateQueries({
          queryKey: selfQueryOptions.queryKey,
        }),
        queryClient.invalidateQueries({
          queryKey: ["authorize"],
        }),
        ...(rootQueryClient !== queryClient
          ? [
              rootQueryClient.invalidateQueries({
                queryKey: selfQueryOptions.queryKey,
              }),
              rootQueryClient.invalidateQueries({
                queryKey: ["authorize"],
              }),
            ]
          : []),
      ]);
      showNotification(
        `ロール「${roleToDelete.name}」を削除しました。`,
        "info",
      );
      setRoleToDelete(null);
    } catch (error) {
      console.error(error);
      showNotification("削除処理中にエラーが発生しました。", "error");
    }
  };

  return (
    <div className="container mx-auto space-y-6 p-6">
      {notification && (
        <div
          className={cn(
            "fixed bottom-4 right-4 z-50 flex items-center gap-2 px-4 py-3 rounded-lg shadow-lg border text-sm animate-in fade-in slide-in-from-bottom-5 duration-300",
            notificationToastClass(notification.type),
          )}
        >
          {notification.type === "success" && <Check className="h-4 w-4" />}
          {notification.type === "info" && <Info className="h-4 w-4" />}
          {notification.type === "error" && <X className="h-4 w-4" />}
          <span>{notification.message}</span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-5">
        <div>
          <h1 className="text-2xl font-bold font-heading tracking-tight flex items-center gap-2">
            <Shield className="h-6 w-6 text-primary" />
            ロール管理
          </h1>
          <p className="text-muted-foreground mt-1">
            システムに適用されるセキュリティロールとその権限を設定・定義します。
          </p>
        </div>
        <Button
          onClick={handleOpenCreate}
          className="w-full sm:w-auto gap-2 bg-primary text-primary-foreground shadow hover:opacity-90"
        >
          <Plus className="h-4 w-4" />
          新規ロール作成
        </Button>
      </div>

      <div className="flex flex-col md:flex-row gap-4 items-center justify-between bg-card p-4 rounded-lg border">
        <div className="relative w-full md:w-80">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            aria-label={"ロールを検索"}
            placeholder="ロール名や説明で検索..."
            className="pl-9"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              if (page !== 1) goToPage(1);
            }}
          />
        </div>
        <div className="flex gap-4 text-sm text-muted-foreground w-full md:w-auto justify-end">
          <span>
            このページ:{" "}
            {isLoading ? (
              <Loader2 className="inline h-3 w-3 animate-spin ml-1" />
            ) : (
              <strong className="text-foreground">{roles.length}</strong>
            )}{" "}
            件
          </span>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center items-center py-20 text-muted-foreground">
          <Loader2 className="h-8 w-8 animate-spin" />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 gap-6">
          {roles.map((role) => (
            <RoleCard
              key={role.id}
              role={role}
              onEdit={handleOpenEdit}
              onDelete={setRoleToDelete}
              isDeleting={isDeleting}
            />
          ))}
        </div>
      )}

      <DeleteRoleDialog
        roleToDelete={roleToDelete}
        onClose={() => setRoleToDelete(null)}
        onConfirm={executeDelete}
        roles={allRoles}
        isDeleting={isDeleting}
      />

      <div className="flex items-center justify-end gap-2 border-t pt-4">
        <Button
          variant="outline"
          size="sm"
          onClick={() => goToPage(Math.max(1, page - 1))}
          disabled={page === 1 || isLoading}
        >
          前へ
        </Button>
        <div className="text-sm font-medium px-4">{page}</div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => goToPage(page + 1)}
          disabled={roles.length < limit || isLoading}
        >
          次へ
        </Button>
      </div>
    </div>
  );
}
