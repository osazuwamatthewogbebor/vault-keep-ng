"use client";

import { useEffect, useState } from "react";
import { X, User } from "lucide-react";
import { apiCall, supabase } from "@/lib/supabase";
import { Spinner } from "@/components/Loading";

interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  initialOrg: string | null;
  onUpdated?: (org: string) => void;
}

export default function ProfileModal({ open, onClose, initialOrg, onUpdated }: ProfileModalProps) {
  const [email, setEmail] = useState("");
  const [org, setOrg] = useState(initialOrg || "");
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setOrg(initialOrg || "");
    setNewPassword("");
    setStatus(null);
    supabase.auth.getUser().then(({ data }) => {
      setEmail(data.user?.email || "");
    });
  }, [open, initialOrg]);

  if (!open) return null;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatus(null);
    try {
      const cleanOrg = org.trim() || "SME Workspace";
      await apiCall("/api/profile", { org: cleanOrg });
      if (newPassword.trim()) {
        if (newPassword.trim().length < 6) {
          throw new Error("New password must be at least 6 characters.");
        }
        const { error } = await supabase.auth.updateUser({ password: newPassword.trim() });
        if (error) throw error;
      }
      onUpdated?.(cleanOrg);
      setNewPassword("");
      setStatus({ ok: true, text: "Profile settings updated." });
    } catch (err: unknown) {
      setStatus({ ok: false, text: err instanceof Error ? err.message : "Could not update profile." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
    >
      <div className="sb-card-elevated w-full max-w-md p-6">
        <div className="flex items-center justify-between border-b border-sb-border pb-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-md border border-sb-brandBorder bg-sb-brandSurface text-sb-brandText">
              <User className="h-4 w-4" />
            </span>
            <h2 id="profile-modal-title" className="text-base font-semibold text-sb-fg">
              Profile Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-sb-fgMuted hover:bg-sb-surface200 hover:text-sb-fg"
            aria-label="Close profile settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-5 space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-sb-fgLight">Account email</label>
            <input type="email" value={email} disabled className="sb-input bg-sb-bgAlt text-sb-fgMuted" />
          </div>

          <div>
            <label htmlFor="profile-org" className="mb-1.5 block text-sm font-medium text-sb-fgLight">
              Workspace / business name
            </label>
            <input
              id="profile-org"
              type="text"
              required
              value={org}
              onChange={(e) => setOrg(e.target.value)}
              placeholder="Sunrise Clinic"
              className="sb-input"
            />
          </div>

          <div>
            <label htmlFor="profile-pw" className="mb-1.5 block text-sm font-medium text-sb-fgLight">
              New password (optional)
            </label>
            <input
              id="profile-pw"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Leave blank to keep current password"
              className="sb-input"
            />
          </div>

          {status && (
            <div
              role="status"
              className={`rounded-md border px-3.5 py-2.5 text-sm font-medium ${
                status.ok
                  ? "border-sb-brandBorder bg-sb-brandSurface text-sb-brandText"
                  : "border-red-200 bg-red-50 text-red-900"
              }`}
            >
              {status.text}
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2">
            <button type="button" onClick={onClose} className="sb-btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="sb-btn-primary">
              {saving && <Spinner className="h-4 w-4" />}
              {saving ? "Saving" : "Save changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
