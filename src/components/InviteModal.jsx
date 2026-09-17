import React, { useState } from "react";
import { API_BASE, getToken, apiErrorMessage } from "../lib/api";

/**
 * Invite a registered student to a specific team.
 * teamId is required — invitations without a team are invalid in Phase 3.
 */
export default function InviteModal({
  toUser,
  teamId,
  onClose,
  onSent,
}: {
  toUser: { _id: string; name: string };
  teamId: string;
  onClose: () => void;
  onSent?: (data: unknown) => void;
}) {
  const [message, setMessage] = useState("Hey! Want to join our team?");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const send = async () => {
    if (!teamId) {
      setError("Select a team before inviting.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/api/invites`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getToken()}`,
        },
        body: JSON.stringify({
          toUserId: toUser._id,
          teamId,
          message,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(apiErrorMessage(data, "Failed to send invite"));
      if (onSent) onSent(data);
      onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to send invite");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 modal-backdrop flex items-center justify-center z-50">
      <div className="w-full max-w-sm card-futuristic rounded-xl p-4">
        <h3 className="text-lg font-semibold text-primary mb-2">
          Invite {toUser.name}
        </h3>
        {!teamId && (
          <p className="text-sm text-red-500 mb-2">
            You must own a team for this event before inviting.
          </p>
        )}
        <textarea
          className="w-full h-24 p-2 input-futuristic rounded"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
        {error && <p className="text-sm text-red-500 mt-2">{error}</p>}
        <div className="mt-3 flex gap-2 justify-end">
          <button
            className="px-3 py-1 rounded btn-outline-gradient"
            onClick={onClose}
            type="button"
          >
            Cancel
          </button>
          <button
            className="px-3 py-1 rounded btn-primary-gradient text-white disabled:opacity-50"
            disabled={loading || !teamId}
            onClick={() => void send()}
            type="button"
          >
            {loading ? "Sending..." : "Send Invite"}
          </button>
        </div>
      </div>
    </div>
  );
}
