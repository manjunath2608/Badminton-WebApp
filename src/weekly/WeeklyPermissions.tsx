import { useEffect, useState } from 'react';
import { onValue, ref, update } from 'firebase/database';
import { ChevronDown, ShieldCheck } from 'lucide-react';
import { Button } from '../components/common/Button';
import { Modal } from '../components/common/Modal';
import { getFirebaseDatabase } from '../lib/firebase';
import type { AppUser } from '../types/auth';
import { adminFeatures, publicFeatures, type WeeklySettings } from './access';

type Changes = Record<string, boolean | null>;

export function WeeklyPermissions({ users }: { users: AppUser[] }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button onClick={() => setOpen(true)} aria-haspopup="dialog">
      <ShieldCheck size={17} /> Weekly permissions
    </Button>
    {open && <PermissionsEditor admins={users.filter(u => u.role === 'admin' && !u.isOwner)}
      close={() => setOpen(false)} />}
  </>;
}

function PermissionsEditor({ admins, close }: { admins: AppUser[]; close: () => void }) {
  const db = getFirebaseDatabase();
  const [settings, setSettings] = useState<WeeklySettings | null>(null);
  const [scope, setScope] = useState('defaults');
  const [changes, setChanges] = useState<Changes>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (!db) return;
    return onValue(ref(db, 'weeklyAccess'), snapshot => setSettings(snapshot.val() ?? {}), () => {
      setSettings(null);
      setError('Cannot load permissions. Check your owner access and reopen this window.');
    });
  }, [db]);

  const personal = scope.startsWith('admins/');
  const group = scope === 'public';
  const count = Object.keys(changes).length;
  const stored: Record<string, boolean | undefined> = (personal
    ? settings?.admins?.[scope.slice(7)]
    : group ? settings?.public : settings?.defaults) ?? {};
  function change(key: string, value: boolean | null) {
    const path = scope + '/' + key;
    const next = { ...changes };
    if ((stored[key] ?? null) === value) delete next[path];
    else next[path] = value;
    setChanges(next);
    setSaved(false);
  }
  async function save() {
    if (!settings || !db || !count || saving) return;
    setSaving(true);
    setError('');
    try {
      // One atomic patch across tabs. Untouched switches keep the latest
      // owner changes, and null removes only the individual override.
      await update(ref(db, 'weeklyAccess'), changes);
      setChanges({});
      setSaved(true);
    } catch {
      setError('Could not save permissions. Your edits are still here. Please retry.');
    } finally {
      setSaving(false);
    }
  }
  function dismiss() {
    if (!saving && (!count || window.confirm('Discard unsaved permission changes?'))) close();
  }
  return <Modal isOpen title="Weekly permissions" size="lg" onClose={dismiss}
    footer={<>
      {error && <p role="alert" className="mb-2 text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span role="status" className="text-sm font-medium text-emerald-800 dark:text-emerald-200">
          {count ? count + (count === 1 ? ' change' : ' changes') : saved ? 'Permissions saved' : 'Up to date'}
        </span>
        <Button disabled={!count || !settings} loading={saving} onClick={save}>Save changes</Button>
      </div>
    </>}>
    {!db ? <p>Connect to the club database to edit access.</p> : !settings ? (!error && <p>Loading permissions…</p>) :
      <fieldset disabled={saving} className="min-w-0 space-y-3 text-sm text-slate-800 dark:text-slate-100">
        <label className="block font-semibold">Edit access for
          <span className="relative mt-1 block overflow-hidden rounded-xl border border-slate-300">
          <select value={scope} onChange={e => setScope(e.target.value)}
            className="block h-11 w-full min-w-0 appearance-none truncate bg-transparent pl-3 pr-9 text-base focus-visible:outline-offset-[-3px]">
            <option value="defaults">All admins · defaults</option>
            <option value="public">Public group link</option>
            {admins.length > 0 && <optgroup label="Individual admins">
              {admins.map(admin => <option key={admin.uid} value={'admins/' + admin.uid}>
                {[admin.displayName, admin.email].filter(Boolean).join(' · ') || admin.uid}
              </option>)}
            </optgroup>}
          </select>
          <ChevronDown size={17} aria-hidden="true" className="pointer-events-none absolute right-3 top-3" />
          </span>
        </label>
        <p className="leading-5">{group
          ? 'Anyone with the link can always read the schedule and rosters. Choose what else they can see.'
          : personal ? 'Change a checkbox to override the default for this admin. Choose “Use default” to remove an exception.'
          : 'These permissions apply to current and future admins. Choose an individual admin above to make exceptions.'}</p>
        <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 dark:divide-slate-700 dark:border-slate-700">
          {Object.entries(group ? publicFeatures : adminFeatures).map(([key, [title, description]]) => {
            const path = scope + '/' + key;
            const value = path in changes ? changes[path] : stored[key];
            const base = 'defaults/' + key;
            const inherited = changes[base] ?? settings.defaults?.[key as keyof typeof adminFeatures] ?? true;
            const enabled = value ?? (personal ? inherited : true);
            return <div key={path} className="flex flex-wrap items-center gap-x-2 px-3">
              <label className="flex min-w-[165px] flex-1 cursor-pointer items-start gap-3 py-3">
                <input type="checkbox" checked={enabled} aria-label={title}
                  className="mt-0.5 size-5 shrink-0 accent-emerald-700" onChange={e => change(key, e.target.checked)} />
                <span><strong className="block">{title}</strong>
                  <span className="block text-xs leading-5 text-slate-600 dark:text-slate-300">{description}</span>
                  {personal && <span className="block text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                    {value == null ? 'Default' : 'Override · Default'} {inherited ? 'on' : 'off'}
                  </span>}
                </span>
              </label>
              {personal && value != null && <Button variant="ghost" size="sm"
                aria-label={'Use default for ' + title} onClick={() => change(key, null)}>Use default</Button>}
            </div>;
          })}
        </div>
        <p className="text-xs leading-5">Only owners can view profit, court rates and permissions. Tournament roles stay unchanged.</p>
      </fieldset>}
  </Modal>;
}
