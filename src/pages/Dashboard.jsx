import React, { useEffect, useMemo, useState } from 'react';
import Radar from '../components/Radar';
import { createSocket } from '../socket';
import InviteTeamModal from '../components/InviteTeamModal';
import { getToken } from '../lib/api';

const API = import.meta.env.VITE_API_URL || 'http://localhost:3000';

export default function Dashboard() {
  const [users, setUsers] = useState([]);
  const [presence, setPresence] = useState({});
  const [inviteTarget, setInviteTarget] = useState(null);
  const [meId, setMeId] = useState('');

  const token = useMemo(() => getToken(), []);

  useEffect(() => {
    if (!token) return;
    fetch(`${API}/api/users/me`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(async (r) => {
        const data = await r.json();
        if (r.ok) setMeId(String((data.data ?? data)._id ?? (data.data ?? data).id ?? ''));
      })
      .catch(() => undefined);

    fetch(`${API}/api/users/search?limit=20`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.message || data.error || 'Failed to load users');
        setUsers(data.data ?? []);
      })
      .catch((e) => console.error(e));
  }, [token]);

  useEffect(() => {
    if (!token) return;
    const socket = createSocket(token);
    socket.on('connect', () => console.log('socket connected'));
    socket.on('presence:update', (p) => {
      setPresence((prev) => ({ ...prev, [p.userId]: p.status }));
    });
    return () => {
      socket.disconnect();
    };
  }, [token]);

  return (
    <div className="max-w-5xl mx-auto p-6">
      <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100 mb-4">Dashboard</h1>
      <p className="text-sm text-gray-600 dark:text-gray-300 mb-6">Users on radar: {users.length}</p>
      <Radar users={users} presenceMap={presence} onInvite={(u)=>setInviteTarget(u)} />
      {inviteTarget && meId && (
        <InviteTeamModal
          toUser={{ id: String(inviteTarget._id ?? inviteTarget.id), name: inviteTarget.name }}
          currentUserId={meId}
          onClose={() => setInviteTarget(null)}
        />
      )}
    </div>
  );
}
