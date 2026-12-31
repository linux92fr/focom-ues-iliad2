import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileClock, LockKeyhole, Save, ShieldCheck, Users, RotateCcw, Loader2, Info } from "lucide-react";
import AdminLayout, { AdminAuthGuard } from "@/components/admin/AdminLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAdminAuth } from "@/contexts/AdminAuthContext";

const permissionFields = [
  { key: "can_view", label: "Consulter", help: "Ouvrir et lire un document." },
  { key: "can_edit", label: "Modifier", help: "Modifier le contenu d'un document." },
  { key: "can_download", label: "Télécharger", help: "Télécharger une copie du document." },
  { key: "can_print", label: "Imprimer", help: "Imprimer un document." },
  { key: "can_comment", label: "Commenter", help: "Ajouter des commentaires." },
  { key: "can_review", label: "Réviser", help: "Utiliser les outils de révision." },
] as const;

type PermissionKey = typeof permissionFields[number]["key"];
type PermissionValues = Record<PermissionKey, boolean>;
type UserDraft = Record<PermissionKey, "inherit" | "allow" | "deny">;
type RoleRow = PermissionValues & { role: string; updated_at: string; updated_by: string | null };
type UserRole = { user_id: string; role: string };
type ProfileRow = { user_id: string; display_name: string | null; email: string | null };
type DbResult<T> = Promise<{ data: T | null; error: unknown }>;
type OnlyOfficeDbClient = {
  from: (table: string) => {
    select: (columns: string) => {
      order: (column: string, options?: { ascending?: boolean }) => {
        limit: (count: number) => DbResult<unknown[]>;
      } & DbResult<unknown[]>;
    } & DbResult<unknown[]>;
    upsert: (values: Record<string, unknown>, options?: { onConflict?: string }) => DbResult<unknown>;
    delete: () => {
      eq: (column: string, value: string) => DbResult<unknown>;
    };
  };
};
type AuditRow = {
  id: number;
  actor_id: string | null;
  target_type: "role" | "user";
  target_id: string;
  action: string;
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  created_at: string;
};

const roles = [
  { id: "admin", label: "Administrateur" },
  { id: "representant", label: "Représentant" },
  { id: "gestionnaire_documents", label: "Gestionnaire de documents" },
  { id: "redacteur", label: "Rédacteur" },
  { id: "secretaire", label: "Secrétaire" },
  { id: "tresorier", label: "Trésorier" },
  { id: "visio", label: "Visio" },
  { id: "adherent", label: "Adhérent" },
  { id: "public", label: "Public" },
];

const emptyRole = (): PermissionValues => ({
  can_view: false, can_edit: false, can_download: false,
  can_print: false, can_comment: false, can_review: false,
});
const emptyUser = (): UserDraft => ({
  can_view: "inherit", can_edit: "inherit", can_download: "inherit",
  can_print: "inherit", can_comment: "inherit", can_review: "inherit",
});
const roleLabel = (id: string) => roles.find((role) => role.id === id)?.label ?? id;
const formatDate = (value: string) => new Date(value).toLocaleString("fr-FR");

function AdminOnlyNotice() {
  return (
    <div className="mx-auto mt-16 max-w-xl">
      <Card><CardContent className="p-8 text-center">
        <LockKeyhole className="mx-auto mb-3 h-10 w-10 text-red-600" />
        <h2 className="text-lg font-bold">Accès réservé aux administrateurs</h2>
        <p className="mt-2 text-sm text-slate-500">Seuls les administrateurs peuvent consulter ou modifier les permissions ONLYOFFICE.</p>
      </CardContent></Card>
    </div>
  );
}

function PermissionsContent() {
  const db = supabase as unknown as OnlyOfficeDbClient;
  const queryClient = useQueryClient();
  const [selectedRole, setSelectedRole] = useState("representant");
  const [selectedUser, setSelectedUser] = useState("");
  const [roleDraftOverride, setRoleDraftOverride] = useState<{ role: string; values: PermissionValues } | null>(null);
  const [userDraftOverride, setUserDraftOverride] = useState<{ userId: string; values: UserDraft } | null>(null);
  const [saving, setSaving] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["onlyoffice-permissions-admin"],
    queryFn: async () => {
      const [roleResult, userPermissionResult, userRoleResult, auditResult, profileResult] = await Promise.all([
        db.from("onlyoffice_role_permissions").select("*"),
        db.from("onlyoffice_user_permissions").select("*"),
        db.from("user_roles").select("user_id, role").order("user_id"),
        db.from("onlyoffice_permission_audit").select("*").order("created_at", { ascending: false }).limit(100),
        db.from("profiles").select("user_id, display_name, email"),
      ]);
      for (const result of [roleResult, userPermissionResult, userRoleResult, auditResult]) {
        if (result.error) throw result.error;
      }
      return {
        roleRows: (roleResult.data ?? []) as RoleRow[],
        userRows: (userPermissionResult.data ?? []) as Array<Partial<PermissionValues> & { user_id: string }>,
        users: (userRoleResult.data ?? []) as UserRole[],
        audit: (auditResult.data ?? []) as AuditRow[],
        profiles: (profileResult.error ? [] : (profileResult.data ?? [])) as ProfileRow[],
      };
    },
  });

  const baseRoleDraft = useMemo(() => {
    const row = data?.roleRows.find((item) => item.role === selectedRole);
    return row
      ? (Object.fromEntries(permissionFields.map(({ key }) => [key, row[key]])) as PermissionValues)
      : emptyRole();
  }, [data, selectedRole]);

  const baseUserDraft = useMemo(() => {
    const row = data?.userRows.find((item) => item.user_id === selectedUser);
    return row
      ? (Object.fromEntries(
          permissionFields.map(({ key }) => {
            const value = row[key];
            return [key, value === null || value === undefined ? "inherit" : value ? "allow" : "deny"];
          }),
        ) as UserDraft)
      : emptyUser();
  }, [data, selectedUser]);

  const roleDraft = roleDraftOverride?.role === selectedRole ? roleDraftOverride.values : baseRoleDraft;
  const userDraft = userDraftOverride?.userId === selectedUser ? userDraftOverride.values : baseUserDraft;

  const profileMap = useMemo(() => {
    const map = new Map<string, ProfileRow>();
    (data?.profiles ?? []).forEach((profile) => {
      map.set(profile.user_id, profile);
    });
    return map;
  }, [data]);

  const userRoles = useMemo(() => {
    const grouped = new Map<string, string[]>();
    (data?.users ?? []).forEach(({ user_id, role }) => {
      grouped.set(user_id, [...(grouped.get(user_id) ?? []), role]);
    });
    return [...grouped.entries()].map(([id, assignedRoles]) => {
      const profile = profileMap.get(id);
      const displayLabel = profile?.display_name?.trim() || profile?.email?.trim() || id;
      return { id, displayLabel, assignedRoles };
    });
  }, [data, profileMap]);

  const selectedUserIsAdmin = userRoles.find((item) => item.id === selectedUser)?.assignedRoles.includes("admin") ?? false;

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["onlyoffice-permissions-admin"] });
  };

  const saveRole = async () => {
    setSaving(true);
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const { error: saveError } = await db.from("onlyoffice_role_permissions").upsert({
        role: selectedRole, ...roleDraft, updated_by: authData.user?.id ?? null, updated_at: new Date().toISOString(),
      }, { onConflict: "role" });
      if (saveError) throw saveError;
      setRoleDraftOverride(null);
      await refresh();
      toast.success("Permissions du rôle enregistrées.");
    } catch (cause) {
      console.error("ONLYOFFICE role permission save failed", cause);
      toast.error("Enregistrement impossible. Vérifiez votre session administrateur et les droits Supabase.");
    } finally { setSaving(false); }
  };

  const saveUser = async () => {
    if (!selectedUser) return;
    setSaving(true);
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const values = Object.fromEntries(permissionFields.map(({ key }) => [
        key, userDraft[key] === "inherit" ? null : userDraft[key] === "allow",
      ]));
      const { error: saveError } = await db.from("onlyoffice_user_permissions").upsert({
        user_id: selectedUser, ...values, updated_by: authData.user?.id ?? null, updated_at: new Date().toISOString(),
      }, { onConflict: "user_id" });
      if (saveError) throw saveError;
      setUserDraftOverride(null);
      await refresh();
      toast.success("Exceptions individuelles enregistrées.");
    } catch (cause) {
      console.error("ONLYOFFICE user permission save failed", cause);
      toast.error("Enregistrement impossible. Vérifiez votre session administrateur et les droits Supabase.");
    } finally { setSaving(false); }
  };

  const resetUser = async () => {
    if (!selectedUser || !window.confirm("Supprimer toutes les exceptions de cet utilisateur et rétablir l'héritage des rôles ?")) return;
    setSaving(true);
    try {
      const { error: deleteError } = await db.from("onlyoffice_user_permissions").delete().eq("user_id", selectedUser);
      if (deleteError) throw deleteError;
      setUserDraftOverride(null);
      await refresh();
      toast.success("Exceptions individuelles supprimées.");
    } catch (cause) {
      console.error("ONLYOFFICE user permission reset failed", cause);
      toast.error("Impossible de réinitialiser les permissions individuelles.");
    } finally { setSaving(false); }
  };

  const updateRole = (key: PermissionKey, checked: boolean) => {
    const next = { ...roleDraft, [key]: checked };
    if (key === "can_view" && !checked) next.can_edit = false;
    if (key === "can_edit" && checked) next.can_view = true;
    setRoleDraftOverride({ role: selectedRole, values: next });
  };

  const updateUser = (key: PermissionKey, value: UserDraft[PermissionKey]) => {
    const next = { ...userDraft, [key]: value };
    if (key === "can_view" && value === "deny") next.can_edit = "deny";
    if (key === "can_edit" && value === "allow") next.can_view = "allow";
    setUserDraftOverride({ userId: selectedUser, values: next });
  };

  return (
    <AdminLayout title="Permissions ONLYOFFICE" breadcrumb={["Administration", "Documents", "Permissions ONLYOFFICE"]}>
      <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <div className="flex items-center gap-2"><ShieldCheck className="h-7 w-7 text-red-600" /><h2 className="text-xl font-bold text-slate-900">Permissions ONLYOFFICE</h2></div>
          <p className="mt-2 max-w-3xl text-sm text-slate-500">Gérez séparément les droits d'accès aux documents ouverts dans ONLYOFFICE. Ces réglages utilisent les tables dédiées et ne modifient pas la matrice générale d'administration.</p>
        </div>
        <Badge variant="outline" className="w-fit">Administrateurs uniquement</Badge>
      </div>

      <div className="mb-6 flex gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950">
        <Info className="mt-0.5 h-5 w-5 shrink-0" />
        <div><p className="font-semibold">Règles d'héritage</p><p className="mt-1">Les permissions individuelles laissées sur « Hériter du rôle » utilisent les droits calculés à partir des rôles de l'utilisateur. Une permission individuelle explicite remplace la valeur héritée pour ce droit.</p><p className="mt-1">Le rôle administrateur conserve le comportement prioritaire actuellement appliqué par l'API : tous les droits sont accordés.</p></div>
      </div>

      {error && <div role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">Impossible de charger les permissions ONLYOFFICE. Vérifiez que les tables dédiées existent et que votre compte dispose des droits administrateur.</div>}

      <Tabs defaultValue="roles" className="space-y-4">
        <TabsList><TabsTrigger value="roles">Par rôle</TabsTrigger><TabsTrigger value="users">Par utilisateur</TabsTrigger><TabsTrigger value="audit">Historique</TabsTrigger></TabsList>

        <TabsContent value="roles">
          <Card><CardHeader><CardTitle>Permissions par rôle</CardTitle></CardHeader><CardContent className="space-y-4">
            <div className="max-w-sm space-y-2"><label className="text-sm font-medium">Rôle à configurer</label><Select value={selectedRole} onValueChange={setSelectedRole}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{roles.map((role) => <SelectItem key={role.id} value={role.id}>{role.label}</SelectItem>)}</SelectContent></Select></div>
            {selectedRole === "admin" && <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Le rôle administrateur dispose de tous les droits par priorité dans l’API ONLYOFFICE. Les valeurs de cette table ne sont donc pas appliquées pour ce rôle et ne peuvent pas être modifiées ici.</div>}
            {isLoading ? <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div> : (
              <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b bg-slate-50 text-left"><th className="p-3">Droit</th><th className="p-3">Description</th><th className="p-3 text-center">Autorisé</th></tr></thead><tbody>
                {permissionFields.map(({ key, label, help }) => <tr key={key} className="border-b"><td className="p-3 font-medium">{label}</td><td className="p-3 text-slate-500">{help}</td><td className="p-3 text-center"><input type="checkbox" className="h-4 w-4 accent-red-600" checked={selectedRole === "admin" ? true : roleDraft[key]} disabled={selectedRole === "admin"} onChange={(event) => updateRole(key, event.target.checked)} aria-label={label} /></td></tr>)}
              </tbody></table></div>
            )}
            <div className="flex justify-end"><Button onClick={saveRole} disabled={saving || isLoading || selectedRole === "admin"}><Save className="mr-2 h-4 w-4" />Enregistrer ce rôle</Button></div>
          </CardContent></Card>
        </TabsContent>

        <TabsContent value="users">
          <Card><CardHeader><CardTitle className="flex items-center gap-2"><Users className="h-5 w-5" />Exceptions individuelles</CardTitle></CardHeader><CardContent className="space-y-4">
            {userRoles.length === 0 ? <div className="rounded-lg border border-dashed p-8 text-center"><Users className="mx-auto mb-3 h-8 w-8 text-slate-400" /><p className="font-medium">Aucun utilisateur avec un rôle enregistré</p><p className="mt-1 text-sm text-slate-500">Les comptes apparaîtront ici lorsqu'un rôle leur sera attribué dans user_roles. Aucun compte n'est créé depuis cette page.</p></div> : <>
              <div className="max-w-xl space-y-2"><label className="text-sm font-medium">Utilisateur</label><Select value={selectedUser} onValueChange={setSelectedUser}><SelectTrigger><SelectValue placeholder="Choisir un utilisateur" /></SelectTrigger><SelectContent>{userRoles.map((item) => <SelectItem key={item.id} value={item.id}>{item.displayLabel} — {item.assignedRoles.map(roleLabel).join(", ")}</SelectItem>)}</SelectContent></Select></div>
              {selectedUserIsAdmin && <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Cet utilisateur possède le rôle administrateur. L’API lui accorde systématiquement tous les droits ; les exceptions individuelles ne sont donc pas appliquées et sont désactivées ici.</div>}
              {selectedUser && <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b bg-slate-50 text-left"><th className="p-3">Droit</th><th className="p-3">Valeur individuelle</th></tr></thead><tbody>
                {permissionFields.map(({ key, label }) => <tr key={key} className="border-b"><td className="p-3 font-medium">{label}</td><td className="p-3"><Select value={userDraft[key]} onValueChange={(value) => updateUser(key, value as UserDraft[PermissionKey])}><SelectTrigger className="max-w-xs" disabled={selectedUserIsAdmin}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="inherit">Hériter du rôle</SelectItem><SelectItem value="allow">Autoriser</SelectItem><SelectItem value="deny">Refuser</SelectItem></SelectContent></Select></td></tr>)}
              </tbody></table></div>}
              <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" onClick={resetUser} disabled={!selectedUser || saving || selectedUserIsAdmin}><RotateCcw className="mr-2 h-4 w-4" />Effacer les exceptions</Button><Button onClick={saveUser} disabled={!selectedUser || saving || selectedUserIsAdmin}><Save className="mr-2 h-4 w-4" />Enregistrer l'utilisateur</Button></div>
            </>}
          </CardContent></Card>
        </TabsContent>

        <TabsContent value="audit">
          <Card><CardHeader><CardTitle className="flex items-center gap-2"><FileClock className="h-5 w-5" />Historique des modifications</CardTitle></CardHeader><CardContent>
            {isLoading ? <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div> : !data?.audit.length ? <p className="py-8 text-center text-sm text-slate-500">Aucune modification enregistrée.</p> : <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b bg-slate-50 text-left"><th className="p-3">Date</th><th className="p-3">Cible</th><th className="p-3">Action</th><th className="p-3">Auteur (ID)</th><th className="p-3">Détail</th></tr></thead><tbody>{data.audit.map((entry) => <tr key={entry.id} className="border-b align-top"><td className="whitespace-nowrap p-3">{formatDate(entry.created_at)}</td><td className="p-3">{entry.target_type === "role" ? roleLabel(entry.target_id) : entry.target_id}</td><td className="p-3">{entry.action}</td><td className="p-3 font-mono text-xs">{entry.actor_id ?? "Non renseigné"}</td><td className="max-w-md p-3"><details><summary className="cursor-pointer text-red-700">Voir les valeurs</summary><pre className="mt-2 whitespace-pre-wrap break-all text-xs">{JSON.stringify({ avant: entry.old_values, après: entry.new_values }, null, 2)}</pre></details></td></tr>)}</tbody></table></div>}
          </CardContent></Card>
        </TabsContent>
      </Tabs>
    </AdminLayout>
  );
}

export default function AdminOnlyOfficePermissions() {
  const { user } = useAdminAuth();
  return (
    <AdminAuthGuard allowedRoles={["admin"]}>
      {user?.role !== "admin" ? (
        <AdminLayout title="Permissions ONLYOFFICE">
          <AdminOnlyNotice />
        </AdminLayout>
      ) : (
        <PermissionsContent />
      )}
    </AdminAuthGuard>
  );
}
