"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  Filter,
  Mail,
  Search,
  UserMinus,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogClose,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { getUsersByMasjid } from "@/lib/actions/user";
import { useRouter, useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { filterSearchUsers } from "@/lib/actions/user";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  declineMasjidInvite,
  getPendingInvites,
  inviteUserToMasjid,
  removeUserFromMasjid,
} from "@/lib/actions/masjid";
import {
  getSeatUsage,
  listMembers,
  setMemberRole,
} from "@/lib/actions/members";
import {
  ASSIGNABLE_ROLES,
  MASJID_ROLE,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  type MasjidRoleKey,
} from "@/lib/masjid-roles";
import { toast } from "@/hooks/use-toast";

type SearchResultUser = {
  id: string;
  name: string;
  email: string;
  image?: string | null;
};

type MasjidInviteRecord = {
  masjidId: string;
  joinDate?: Date | string | null;
};

type MasjidUser = {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  role?: string | null;
  admin?: boolean | null;
  masjidInvites: MasjidInviteRecord[];
};

type PendingInvite = {
  id: string;
  createdAt: Date | string;
  expiresAt: Date | string;
  status: string;
  user: { email: string };
};

const inviteDate = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", year: "numeric",
  hour: "numeric", minute: "2-digit", timeZoneName: "short",
});

// Per-masjid role presentation. The legacy global-role maps below are kept for
// members who predate MasjidMember and still resolve to the old strings.
const masjidRoleTone: Record<string, string> = {
  OWNER: "bg-[#550C18] text-white hover:bg-[#550C18]",
  ADMIN: "bg-[#550C18]/10 text-[#550C18] hover:bg-[#550C18]/10",
  CONTENT_EDITOR: "bg-[#EEF2FF] text-[#3730A3] hover:bg-[#EEF2FF]",
  PRAYER_TIMES: "bg-[#F7EEE5] text-[#8A5A12] hover:bg-[#F7EEE5]",
  FINANCE: "bg-[#EEF7F2] text-[#0F6A4B] hover:bg-[#EEF7F2]",
  VIEWER: "bg-slate-100 text-slate-700 hover:bg-slate-100",
};

const roleLabelMap: Record<string, string> = {
  mosque_admin: "Mosque Admin",
  content: "Content",
  timings: "Timings",
  donations: "Donations",
  user: "Member",
};

const roleToneMap: Record<string, string> = {
  mosque_admin:
    "bg-[#550C18] text-white hover:bg-[#550C18]",
  content:
    "bg-[#550C18]/10 text-[#550C18] hover:bg-[#550C18]/10",
  timings:
    "bg-[#F7EEE5] text-[#8A5A12] hover:bg-[#F7EEE5]",
  donations:
    "bg-[#EEF7F2] text-[#0F6A4B] hover:bg-[#EEF7F2]",
  user:
    "bg-slate-100 text-slate-700 hover:bg-slate-100",
};

export default function UsersPage() {
  const [searchQuery, setSearchQuery] = useState("");
  const [emailQuery, setEmailQuery] = useState("");
  const masjidId = useSearchParams().get("masjidId");
  const { data: session } = authClient.useSession();
  const [users, setUsers] = useState<MasjidUser[]>([]);
  const [selectedUser, setSelectedUser] = useState<SearchResultUser | null>(null);
  const [searchResults, setSearchResults] = useState<SearchResultUser[]>([]);
  const [showUsers, setShowUsers] = useState(false);
  const [pendingInvites, setPendingInvites] = useState<PendingInvite[]>([]);
  const [decliningLoading, setDecliningLoading] = useState(false);
  const [removingLoading, setRemovingLoading] = useState(false);
  const router = useRouter();
  const [removeUserModal, setRemoveUserModal] = useState(false);
  const [inviteUserModal, setInviteUserModal] = useState(false);
  // Per-masjid roles
  const [inviteRole, setInviteRole] = useState<MasjidRoleKey>(MASJID_ROLE.VIEWER);
  const [memberRoles, setMemberRoles] = useState<Record<string, MasjidRoleKey>>({});
  const [seats, setSeats] = useState<{ used: number; limit: number; hasRoom: boolean } | null>(null);
  const [savingRole, setSavingRole] = useState<string | null>(null);
  const [pendingInvitesModal, setPendingInvitesModal] = useState(false);

  const fetchUsers = useCallback(async () => {
    if (!masjidId || !session?.user?.id) return;

    const users = await getUsersByMasjid(masjidId, session.user.id);
    setUsers(users as MasjidUser[]);
    const pendingInvites = await getPendingInvites(masjidId);
    setPendingInvites(pendingInvites);
  }, [masjidId, session?.user?.id]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const handleSearchUsers = async (value: string) => {
    if (!value || value.length < 3) {
      setSearchResults([]);
      return;
    }

    try {
      const results = await filterSearchUsers(value, masjidId as string, session)
      setSearchResults(results);
      setSelectedUser(null);
    } catch (error) {
      console.error("Error searching users:", error);
      setSearchResults([]);
    }
  };

  const filteredUsers = users.filter(
    (user) =>
      user.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      user.email.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // Seat usage + current roles, refreshed alongside the member list.
  const loadRoles = useCallback(async () => {
    if (!masjidId) return;
    try {
      const [usage, members] = await Promise.all([
        getSeatUsage(masjidId as string),
        listMembers(masjidId as string),
      ]);
      setSeats(usage);
      setMemberRoles(
        Object.fromEntries(members.map((m: any) => [m.id, m.role as MasjidRoleKey]))
      );
    } catch {
      // Non-fatal: the page still lists members without role controls.
    }
  }, [masjidId]);

  useEffect(() => {
    loadRoles();
  }, [loadRoles]);

  const handleRoleChange = async (userId: string, role: MasjidRoleKey) => {
    setSavingRole(userId);
    const previous = memberRoles[userId];
    setMemberRoles((prev) => ({ ...prev, [userId]: role }));

    const res = await setMemberRole(masjidId as string, userId, role);
    if (res.error) {
      // Roll back the optimistic update.
      setMemberRoles((prev) => ({ ...prev, [userId]: previous }));
      toast({ title: "Error", description: res.message, variant: "destructive" });
    } else {
      toast({ title: "Role updated", description: res.message });
    }
    setSavingRole(null);
  };

  const handleInviteUser = async () => {
    if (!selectedUser) return;
    const invite = await inviteUserToMasjid(
      masjidId as string,
      selectedUser.id,
      session?.user.id as string,
      inviteRole
    );
    if (invite.error) {
      toast({
        title: "Error",
        description: invite.message,
        variant: "destructive",
      });
    } else {
      toast({
        title: "Success",
      });
      router.refresh();
      setInviteUserModal(false);
      setSelectedUser(null);
      setEmailQuery("");
      setSearchQuery("");
      setSearchResults([]);
      setShowUsers(false);
      setInviteRole(MASJID_ROLE.VIEWER);
      fetchUsers();
      loadRoles();
    }
  }

  const handleDeclineInvite = async (inviteId: string) => {
    setDecliningLoading(true);
    const invite = await declineMasjidInvite(inviteId);
    if (invite.error) {
      toast({
        title: "Error",
        description: invite.message,
        variant: "destructive",
      });
      return;
    }
    toast({
      title: "Success",
      description: invite.message,
    });
    router.refresh();
    fetchUsers();
    setPendingInvites(pendingInvites.filter((invite) => invite.id !== inviteId));
    setDecliningLoading(false);
    setPendingInvitesModal(false);
  }

  const handleRemoveUser = async (userId: string) => {
    setRemovingLoading(true);
    const user = await removeUserFromMasjid(masjidId as string, userId);
    if (user.error) {
      toast({
        title: "Error",
        description: user.message,
        variant: "destructive",
      });
    } else {
      toast({
        title: "Success",
        description: user.message,
      });
      router.refresh();
      fetchUsers();
      setRemovingLoading(false);
      setRemoveUserModal(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-[32px] border border-[#550C18]/10 bg-[linear-gradient(135deg,rgba(85,12,24,0.08),rgba(255,255,255,1)_42%,rgba(85,12,24,0.03))] p-6 shadow-[0_30px_80px_-56px_rgba(85,12,24,0.55)] md:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <Badge className="border border-[#550C18]/10 bg-white/80 text-[#550C18] hover:bg-white">
              User Access
            </Badge>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight text-[#2e0c12] md:text-4xl">
              Keep the team organized without giving everyone the whole dashboard.
            </h1>
            <p className="mt-3 text-base text-[#6d5560] md:text-lg">
              Invite the right people, review pending access, and keep permissions aligned with
              real responsibilities inside the masjid.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Dialog open={pendingInvitesModal} onOpenChange={setPendingInvitesModal}>
              <DialogTrigger asChild>
                <Button
                  variant="outline"
                  className="border-[#550C18]/20 text-[#550C18] hover:bg-[#550C18]/5"
                >
                  <Mail className="mr-2 h-4 w-4" />
                  Pending Invites
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Pending Invites</DialogTitle>
                  <DialogDescription>View all pending invites sent to users</DialogDescription>
                </DialogHeader>
                <hr className="border-[#550C18]/40 shadow-sm shadow-[#550C18]/40" />
                <div className="space-y-4">
                  {pendingInvites.map((invite) => {
                    const isExpired = new Date(invite.expiresAt) < new Date();
                    const isDeclined = invite.status === "declined";
                    const isDisabled = isExpired || isDeclined;

                    return (
                      <div
                        key={invite.id}
                        className={cn(
                          "rounded-lg border p-4",
                          isDisabled ? "bg-gray-100 opacity-50" : "border-[#550C18]/40"
                        )}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <p className="break-all font-medium">{invite.user.email}</p>
                            <p className="text-sm text-gray-500">
                              Invited {inviteDate.format(new Date(invite.createdAt))}
                            </p>
                            <p className="text-sm text-gray-500">
                              {isExpired ? "Expired" : "Expires"} {inviteDate.format(new Date(invite.expiresAt))}
                            </p>
                          </div>
                          <div className="shrink-0">
                            <Button
                              variant="outline"
                              size="icon"
                              className={cn(
                                "ml-auto h-8 w-8 border-red-800 p-0 hover:bg-red-800 hover:text-white",
                                decliningLoading && "cursor-not-allowed opacity-50"
                              )}
                              onClick={() => handleDeclineInvite(invite.id)}
                              disabled={decliningLoading}
                            >
                              <UserMinus className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {pendingInvites.length === 0 && (
                    <p className="mb-3 mt-3 text-center text-gray-500">No pending invites</p>
                  )}
                </div>
              </DialogContent>
            </Dialog>

            {seats && (
              <span className="mr-3 self-center text-sm text-[#6b7280]">
                {seats.used} of {seats.limit} seat{seats.limit === 1 ? "" : "s"} used
                {!seats.hasRoom && (
                  <Link
                    href={`/dashboard/billing?masjidId=${masjidId ?? ""}`}
                    className="ml-2 font-medium text-[#550C18] underline"
                  >
                    Upgrade
                  </Link>
                )}
              </span>
            )}
            <Dialog open={inviteUserModal} onOpenChange={setInviteUserModal}>
              <DialogTrigger asChild>
                <Button className="bg-[#550C18] text-white hover:bg-[#6a1220]">
                  <Mail className="mr-2 h-4 w-4" />
                  Invite User
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-[525px]">
                <DialogHeader>
                  <DialogTitle>Invite User</DialogTitle>
                  <DialogDescription>
                    Invite a user to join your masjid management
                  </DialogDescription>
                </DialogHeader>
                <div className="grid gap-2">
                  <Label htmlFor="user-email">Email</Label>
                  <Popover open={showUsers} onOpenChange={setShowUsers}>
                    <PopoverTrigger asChild>
                      <Button variant="outline" className="w-full">
                        {selectedUser ? (
                          <div className="flex w-full items-center justify-between">
                            <span>{selectedUser.email}</span>
                            <ChevronDown className="h-4 w-4" />
                          </div>
                        ) : (
                          <div className="flex w-full items-center justify-between">
                            Enter email address
                            <ChevronDown className="h-4 w-4" />
                          </div>
                        )}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                      <Command>
                        <CommandInput
                          id="user-email"
                          placeholder="Enter email address"
                          value={emailQuery}
                          onValueChange={(value) => {
                            setEmailQuery(value);
                            setShowUsers(Boolean(value));
                            handleSearchUsers(value);
                          }}
                          className="h-9"
                        />
                        <CommandList>
                          <CommandEmpty>No users found.</CommandEmpty>
                          <CommandGroup>
                            {searchResults.map((user) => (
                              <CommandItem
                                key={user.id}
                                value={user.email}
                                onSelect={() => {
                                  setSelectedUser(user);
                                  setShowUsers(false);
                                }}
                              >
                                <div className="flex items-center">
                                  <span>{user.email}</span>
                                </div>
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                </div>

                {/* Role selection — determines what the invitee can reach. */}
                <div className="mt-4">
                  <label className="mb-2 block text-sm font-medium text-[#3A3A3A]">
                    Role
                  </label>
                  <div className="grid gap-2">
                    {ASSIGNABLE_ROLES.map((role) => (
                      <button
                        key={role}
                        type="button"
                        onClick={() => setInviteRole(role)}
                        className={cn(
                          "rounded-lg border-2 p-3 text-left transition-colors",
                          inviteRole === role
                            ? "border-[#550C18] bg-[#550C18]/5"
                            : "border-gray-200 hover:border-[#550C18]/40"
                        )}
                      >
                        <span className="block text-sm font-medium text-[#1f2937]">
                          {ROLE_LABELS[role]}
                        </span>
                        <span className="block text-xs text-gray-500">
                          {ROLE_DESCRIPTIONS[role]}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {seats && !seats.hasRoom && (
                  <p className="mt-3 text-sm text-amber-600">
                    All {seats.limit} seats are in use. Upgrade to Pro or remove a
                    member to invite someone else.
                  </p>
                )}

                <DialogFooter>
                  <Button
                    onClick={handleInviteUser}
                    disabled={!selectedUser || (seats ? !seats.hasRoom : false)}
                    className="bg-[#550C18] hover:bg-[#78001A] text-white"
                  >
                    Invite User
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </section>

      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-[#550C18]">People & Permissions</h2>
          <p className="text-[#3A3A3A]/70">
            Review roles, search members, and keep access scoped correctly.
          </p>
        </div>
        <Badge variant="outline" className="w-fit border-[#550C18]/15 px-3 py-1 text-[#550C18]">
          Focused roles. Cleaner operations.
        </Badge>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 justify-center">
        <Card className="bg-white border-[#550C18]/10 hover:shadow-md transition-shadow">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg font-medium text-[#3A3A3A]">
              Total Users
            </CardTitle>
            <CardDescription className="text-[#3A3A3A]/70">
              All users under this masjid
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-[#550C18]">
              {users.length}
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white border-[#550C18]/10 hover:shadow-md transition-shadow col-span-1">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg font-medium text-[#3A3A3A]">
              Pending Invites
            </CardTitle>
            <CardDescription className="text-[#3A3A3A]/70">
                Number of pending invites
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-[#550C18]">
              {pendingInvites.length}
            </div>
            <p className="text-xs text-[#3A3A3A]/70 mt-1">Number of pending invites</p>
          </CardContent>
        </Card>

        <Card className="bg-white border-[#550C18]/10 hover:shadow-md transition-shadow">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg font-medium text-[#3A3A3A]">
              Role Coverage
            </CardTitle>
            <CardDescription className="text-[#3A3A3A]/70">
              Make sure every workflow has a clear owner
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {["mosque_admin", "content", "timings", "donations"].map((role) => (
                <Badge key={role} className={roleToneMap[role]}>
                  {roleLabelMap[role]}
                </Badge>
              ))}
            </div>
            <p className="text-sm text-[#6d5560]">
              Roles now map directly to operational responsibility instead of broad access.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="bg-white border-[#550C18]/10">
        <CardHeader>
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <CardTitle className="text-xl font-semibold text-[#3A3A3A]">
                User Management
              </CardTitle>
              <CardDescription className="text-[#3A3A3A]/70">
                View and manage user accounts
              </CardDescription>
            </div>
            <div className="flex items-center gap-3">
              <div className="relative w-full md:w-[300px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#3A3A3A]/50" />
                <Input
                  placeholder="Search users..."
                  className="pl-10 border-[#550C18]/20 focus:border-[#550C18] focus:ring-[#550C18]"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
              <Button
                variant="outline"
                size="icon"
                className="border-[#550C18]/20 text-[#3A3A3A] hover:bg-[#550C18]/5"
              >
                <Filter className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border">
            <div className="grid grid-cols-3 p-4 bg-muted/50 text-sm font-medium">
              <div>User</div>
              <div>Email</div>
              <div>Actions</div>  
            </div>
            {filteredUsers.length > 0 ? (
              filteredUsers.map((user) => (
                <div
                  key={user.id}
                  className="grid grid-cols-3 p-4 border-t hover:bg-muted/20 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <Avatar className="h-8 w-8">
                      <AvatarFallback className="bg-[#550C18]/10 text-[#550C18] text-xs">
                        {user.name.split(" ")[0]?.charAt(0) +
                          user.name.split(" ")[1]?.charAt(0)}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <p className="text-sm font-medium text-[#3A3A3A]">
                        {user.name}
                      </p>
                      <p className="text-xs text-[#3A3A3A]/70">
                        Since {user.masjidInvites
                          .filter((invite: MasjidInviteRecord) => invite.masjidId === masjidId)
                          .sort(
                            (a: MasjidInviteRecord, b: MasjidInviteRecord) =>
                              new Date(b.joinDate || 0).getTime() - new Date(a.joinDate || 0).getTime()
                          )[0]
                          ?.joinDate.toLocaleDateString() || "N/A"}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col justify-center">
                    <p className="text-sm text-[#3A3A3A]">{user.email}</p>
                    <div className="mt-1 flex items-center gap-2">
                      {memberRoles[user.id] === MASJID_ROLE.OWNER ? (
                        <Badge className={masjidRoleTone.OWNER}>
                          {ROLE_LABELS.OWNER}
                        </Badge>
                      ) : memberRoles[user.id] ? (
                        <select
                          value={memberRoles[user.id]}
                          disabled={savingRole === user.id}
                          onChange={(e) =>
                            handleRoleChange(user.id, e.target.value as MasjidRoleKey)
                          }
                          aria-label={`Role for ${user.name}`}
                          className={cn(
                            "rounded-full border-0 px-2.5 py-1 text-xs font-medium outline-none ring-1 ring-inset ring-black/5 disabled:opacity-60",
                            masjidRoleTone[memberRoles[user.id]] ?? masjidRoleTone.VIEWER
                          )}
                        >
                          {ASSIGNABLE_ROLES.map((role) => (
                            <option key={role} value={role}>
                              {ROLE_LABELS[role]}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Badge className={roleToneMap[user.role ?? "user"] || roleToneMap.user}>
                          {roleLabelMap[user.role ?? "user"] || "Member"}
                        </Badge>
                      )}
                      {user.admin && (
                        <Badge variant="outline" className="border-[#550C18]/15 text-[#550C18]">
                          Admin
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Dialog open={removeUserModal} onOpenChange={setRemoveUserModal}>
                      <DialogTrigger asChild>
                        {/* <TooltipProvider delayDuration={0}>
                           <Tooltip>
                            <TooltipTrigger asChild> */}
                              <Button
                                type="button"
                                variant="outline" 
                                size="sm"
                                className="h-8 w-8 p-0"
                                aria-label="Remove User"
                                aria-placeholder="Remove User"
                                title="Remove User"
                              >
                                <UserMinus className="h-4 w-4" />
                              </Button>
                            {/* </TooltipTrigger>
                            <TooltipContent>
                              <span>Remove User</span>
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider> */}
                      </DialogTrigger>
                      <DialogContent className="sm:max-w-[425px]">
                        <DialogHeader>
                          <DialogTitle>Remove User</DialogTitle>
                        </DialogHeader>
                        <div className="py-4">
                          <p>Are you sure you want to remove this user from the masjid?</p>
                        </div>
                        <div className="flex justify-end gap-3">
                          <DialogClose asChild>
                            <Button type="button" variant="outline">Cancel</Button>
                          </DialogClose>
                          <Button 
                            type="button"
                            variant="destructive" 
                            onClick={() => handleRemoveUser(user.id)} 
                            disabled={removingLoading}
                          >
                            Remove User
                          </Button>
                        </div>
                      </DialogContent>
                    </Dialog>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center p-8 border-t">
                <Users className="h-16 w-16 mx-auto text-[#550C18]/50 mb-4" />
                <h3 className="text-lg font-medium text-[#3A3A3A] mb-2">
                  No users found
                </h3>
                <p className="text-[#3A3A3A]/70 mb-4">
                  No users match your search criteria. Try adjusting your
                  search.
                </p>
                <Button
                  variant="outline"
                  className="border-[#550C18]/20 text-[#550C18] hover:bg-[#550C18]/5"
                  onClick={() => setSearchQuery("")}
                >
                  Reset Search
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
