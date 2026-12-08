"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Trash2, UserPlus } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createAdmin, deleteAdmin, fetchAdmins } from "./actions";

type Data = Awaited<ReturnType<typeof fetchAdmins>>;

const formatDate = (value: Date) =>
  new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" });

function details(admin: Data["admins"][number]): string {
  const parts: string[] = [];
  if (admin.addedAt) {
    const by = admin.addedBy ? ` by ${admin.addedBy}` : "";
    parts.push(`Added ${formatDate(admin.addedAt)}${by}`);
  }
  // Undefined means the database does not track sign-ins yet.
  if (admin.lastSignInAt !== undefined) {
    parts.push(
      admin.lastSignInAt
        ? `Last signed in ${formatDate(admin.lastSignInAt)}`
        : "No sign-in recorded",
    );
  }
  return parts.join(" · ");
}

export default function AdminsPage() {
  const [data, setData] = useState<Data | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await fetchAdmins());
      setLoadFailed(false);
    } catch {
      setData(null);
      setLoadFailed(true);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request resolves
    load();
  }, [load]);

  const change = async (
    action: () => ReturnType<typeof createAdmin>,
    success: string,
  ) => {
    setBusy(true);
    setMessage("");
    try {
      const result = await action();
      setMessage(result.ok ? success : result.error);
      if (result.ok) setEmail("");
    } catch {
      setMessage("The change failed. Please try again.");
    }
    await load();
    setBusy(false);
  };

  return (
    <PageContainer className="max-w-2xl">
      <Link href="/admin" className="text-sm underline">
        Back to Admin Panel
      </Link>
      <h1 className="text-3xl font-bold mt-4 mb-6">Admins</h1>

      {loadFailed && (
        <p>
          Could not load the admin list. <Link href="/admin">Sign in</Link> and
          try again.
        </p>
      )}
      {!loadFailed && !data && <p>Loading...</p>}

      {data && (
        <>
          <form
            className="flex gap-2 mb-4"
            onSubmit={(event) => {
              event.preventDefault();
              change(() => createAdmin(email), "Admin added.");
            }}
          >
            <Input
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="Email they use to sign in to F3 Nation"
              aria-label="New admin email"
            />
            <Button type="submit" disabled={busy}>
              <UserPlus className="h-4 w-4 mr-2" /> Add
            </Button>
          </form>
          <p className="text-sm mb-4 min-h-5" role="status">
            {message}
          </p>

          <ul className="divide-y border rounded-md">
            {data.admins.map((admin) => {
              const isYou =
                admin.email.toLowerCase() === data.you.toLowerCase();
              return (
                <li
                  key={admin.email}
                  className="flex items-center justify-between gap-2 px-4 py-2"
                >
                  <div className="mr-auto">
                    {admin.name && <p className="font-medium">{admin.name}</p>}
                    <p className="break-all">{admin.email}</p>
                    <p className="text-xs text-muted-foreground">
                      {details(admin)}
                    </p>
                  </div>
                  {isYou ? (
                    <span className="text-sm text-muted-foreground">You</span>
                  ) : (
                    <Button
                      variant="ghost"
                      size="icon"
                      disabled={busy}
                      aria-label={`Remove ${admin.email}`}
                      title="Remove admin"
                      onClick={() => {
                        if (confirm(`Remove ${admin.email} as an admin?`)) {
                          change(
                            () => deleteAdmin(admin.email),
                            "Admin removed.",
                          );
                        }
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </PageContainer>
  );
}
