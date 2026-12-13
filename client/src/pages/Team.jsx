import { useCallback, useEffect, useState } from 'react';
import { useStudio } from '../lib/context.js';
import { api, errorMessage } from '../lib/api.js';
import {
  Badge,
  Button,
  Card,
  CopyButton,
  EmptyState,
  ErrorBanner,
  Icon,
  LoadingPanel,
  Modal,
  Notice,
  SectionHeader,
} from '../components/ui.jsx';

function formatDate(value) {
  try {
    return new Intl.DateTimeFormat('en', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(value));
  } catch {
    return '';
  }
}

function inviteStatus(invite) {
  if (invite.expiresAt && Date.parse(invite.expiresAt) <= Date.now()) return 'Expired';
  if (invite.uses >= invite.maxUses) return 'Used up';
  return 'Active';
}

export function Team() {
  const { user, notify } = useStudio();
  const [users, setUsers] = useState([]);
  const [selfId, setSelfId] = useState('');
  const [invites, setInvites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [passwordTarget, setPasswordTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [inviteForm, setInviteForm] = useState({ role: 'member', maxUses: 1, expiresDays: 7 });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [usersData, invitesData] = await Promise.all([api.adminUsers(), api.adminInvites()]);
      setUsers(usersData.users || []);
      setSelfId(usersData.selfId || '');
      setInvites(invitesData.invites || []);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function patchUser(target, patch, message) {
    setBusyId(target.id);
    setError('');
    try {
      await api.adminPatchUser(target.id, patch);
      notify(message);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId('');
    }
  }

  async function resetPassword(event) {
    event.preventDefault();
    if (!passwordTarget) return;
    setBusyId(passwordTarget.id);
    setError('');
    try {
      await api.adminResetPassword(passwordTarget.id, newPassword);
      notify(`Password reset for ${passwordTarget.name}. Their session was signed out.`);
      setPasswordTarget(null);
      setNewPassword('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId('');
    }
  }

  async function createInvite(event) {
    event.preventDefault();
    setError('');
    try {
      const data = await api.adminCreateInvite({
        role: inviteForm.role,
        maxUses: Number(inviteForm.maxUses) || 1,
        expiresDays: Number(inviteForm.expiresDays) || 7,
      });
      notify(`Invite created: ${data.invite.code}`);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function deleteInvite(code) {
    setError('');
    try {
      await api.adminDeleteInvite(code);
      notify('Invite deleted', 'info');
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  if (user?.role !== 'admin') {
    return (
      <div className="page">
        <SectionHeader eyebrow="ADMIN" title="Team" description="Team management is for studio administrators." />
        <Notice tone="warning" title="Administrators only" icon="shield">
          Ask a studio administrator if you need an invite or an account change.
        </Notice>
      </div>
    );
  }

  return (
    <div className="page">
      <SectionHeader
        eyebrow="ADMINISTRATION"
        title="Team & Invites"
        description="Manage accounts, roles and invite codes. Daily AI limits are shown per member; disabled members are signed out immediately."
        actions={
          <Button variant="secondary" size="sm" icon="refresh" onClick={load} loading={loading}>
            Refresh
          </Button>
        }
      />

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      {loading ? (
        <LoadingPanel title="Loading team…" description="Fetching accounts and invites." />
      ) : (
        <>
          <Card className="team-card">
            <div className="card-heading">
              <div>
                <div className="eyebrow">ACCOUNTS</div>
                <h2>Members ({users.length})</h2>
              </div>
              <Icon name="shield" size={20} className="heading-icon" />
            </div>
            {users.length ? (
              <div className="team-table-wrap">
                <table className="team-table">
                  <thead>
                    <tr>
                      <th>Member</th>
                      <th>Role</th>
                      <th>Joined</th>
                      <th>Usage today</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((member) => {
                      const isSelf = member.id === selfId;
                      return (
                        <tr key={member.id}>
                          <td>
                            <strong>{member.name}</strong>
                            {isSelf ? <Badge tone="gold">You</Badge> : null}
                            <small className="team-email">{member.email}</small>
                          </td>
                          <td>
                            <Badge tone={member.role === 'admin' ? 'gold' : 'neutral'}>
                              {member.role === 'admin' ? 'Admin' : 'Member'}
                            </Badge>
                          </td>
                          <td>{formatDate(member.createdAt)}</td>
                          <td>
                            {member.usage?.text ?? 0}/{member.limits?.text ?? '–'} text ·{' '}
                            {member.usage?.image ?? 0}/{member.limits?.image ?? '–'} images
                          </td>
                          <td>
                            <Badge tone={member.disabled ? 'danger' : 'ok'}>
                              {member.disabled ? 'Disabled' : 'Active'}
                            </Badge>
                          </td>
                          <td>
                            <div className="team-actions">
                              {member.role === 'admin' ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={isSelf || busyId === member.id}
                                  onClick={() =>
                                    patchUser(member, { role: 'member' }, `${member.name} is now a member`)
                                  }
                                >
                                  Make member
                                </Button>
                              ) : (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={busyId === member.id}
                                  onClick={() =>
                                    patchUser(member, { role: 'admin' }, `${member.name} is now an administrator`)
                                  }
                                >
                                  Make admin
                                </Button>
                              )}
                              {member.disabled ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={busyId === member.id}
                                  onClick={() =>
                                    patchUser(member, { disabled: false }, `${member.name} re-enabled`)
                                  }
                                >
                                  Enable
                                </Button>
                              ) : (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="danger-text"
                                  disabled={isSelf || busyId === member.id}
                                  onClick={() =>
                                    patchUser(member, { disabled: true }, `${member.name} disabled and signed out`)
                                  }
                                >
                                  Disable
                                </Button>
                              )}
                              <Button
                                variant="ghost"
                                size="sm"
                                icon="key"
                                onClick={() => {
                                  setPasswordTarget(member);
                                  setNewPassword('');
                                }}
                              >
                                Reset password
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState icon="shield" title="No accounts yet" description="Accounts appear here after the first sign-in." compact />
            )}
          </Card>

          <div className="team-grid">
            <Card className="form-card">
              <form onSubmit={createInvite}>
                <div className="card-heading">
                  <div>
                    <div className="eyebrow">INVITE</div>
                    <h2>Create invite code</h2>
                  </div>
                  <Icon name="plus" size={20} className="heading-icon" />
                </div>
                <label className="field">
                  <span>Role for the new account</span>
                  <select
                    value={inviteForm.role}
                    onChange={(event) => setInviteForm({ ...inviteForm, role: event.target.value })}
                  >
                    <option value="member">Member</option>
                    <option value="admin">Administrator</option>
                  </select>
                </label>
                <label className="field">
                  <span>Max uses</span>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={inviteForm.maxUses}
                    onChange={(event) => setInviteForm({ ...inviteForm, maxUses: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Expires in (days)</span>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={inviteForm.expiresDays}
                    onChange={(event) => setInviteForm({ ...inviteForm, expiresDays: event.target.value })}
                  />
                </label>
                <Button type="submit" icon="plus" full>
                  Create invite
                </Button>
              </form>
            </Card>

            <Card className="team-card">
              <div className="card-heading">
                <div>
                  <div className="eyebrow">CODES</div>
                  <h2>Invite codes ({invites.length})</h2>
                </div>
                <Icon name="key" size={20} className="heading-icon" />
              </div>
              {invites.length ? (
                <ul className="invite-list">
                  {invites.map((invite) => (
                    <li key={invite.code} className="invite-row">
                      <div className="invite-main">
                        <code>{invite.code}</code>
                        <span>
                          {invite.role} · {invite.uses}/{invite.maxUses} used
                          {invite.expiresAt ? ` · expires ${formatDate(invite.expiresAt)}` : ''}
                        </span>
                      </div>
                      <Badge tone={inviteStatus(invite) === 'Active' ? 'ok' : 'neutral'}>
                        {inviteStatus(invite)}
                      </Badge>
                      <CopyButton text={invite.code} label="Copy code" />
                      <Button variant="ghost" size="sm" className="danger-text" onClick={() => deleteInvite(invite.code)}>
                        Delete
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState icon="key" title="No invite codes" description="Create one to add a team member." compact />
              )}
              <p className="team-note">
                Share a code privately (message, not a public post). Anyone with a valid code can
                create an account until it expires or its uses run out.
              </p>
            </Card>
          </div>
        </>
      )}

      <Modal
        open={Boolean(passwordTarget)}
        title="Reset password"
        description={
          passwordTarget
            ? `Set a new password for ${passwordTarget.name}. They will be signed out everywhere.`
            : ''
        }
        onClose={() => setPasswordTarget(null)}
      >
        {passwordTarget ? (
          <form onSubmit={resetPassword} className="modal-body">
            <label className="field">
              <span>
                New password <em>*</em>
              </span>
              <input
                type="password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                minLength={10}
                maxLength={200}
                autoComplete="new-password"
                placeholder="At least 10 characters"
                required
              />
            </label>
            <div className="modal-actions">
              <Button variant="secondary" onClick={() => setPasswordTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" icon="key" loading={busyId === passwordTarget.id}>
                Reset password
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}
