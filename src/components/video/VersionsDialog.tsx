import { useEffect, useState } from 'react';
import { listVersions, type SavedVersion } from '../../lib/studio/videoLocalStore';
import { formatTime, videoDurationMs } from '../../lib/studio/videoDocument';
import { Empty, ghost, Modal, solid } from './studioUi';

/** Earlier copies of this project, kept in this browser. Restoring is an ordinary edit, so Undo takes it back. */
export default function VersionsDialog({ projectId, onRestore, onKeep, onClose }: { projectId: string | null; onRestore: (v: SavedVersion) => void; onKeep: (name: string) => Promise<boolean>; onClose: () => void }) {
  const [list, setList] = useState<SavedVersion[] | null>(null);
  const [name, setName] = useState('');
  const load = () => void listVersions(projectId).then(setList);
  useEffect(load, [projectId]);
  return (
    <Modal title="Version history" onClose={onClose}>
      <div className="space-y-3" data-testid="versions">
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void onKeep(name.trim() || 'Kept by you').then(() => { setName(''); load(); }); }}>
          <input aria-label="Name this version" placeholder="Name this version" maxLength={60} className="min-w-0 flex-1 rounded-md border border-white/15 bg-black/30 px-2 py-1.5 text-sm" value={name} onChange={(e) => setName(e.target.value)} />
          <button className={solid}>Keep this version</button>
        </form>
        {list && !list.length && <Empty>No versions yet. One is kept each time you press Save, before big changes, and every few minutes while you work.</Empty>}
        <ul className="divide-y divide-white/10">{list?.map((v) => (
          <li key={v.id} className="flex items-center gap-3 py-2 text-sm">
            <span className="min-w-0 flex-1"><span className="block truncate">{v.label}</span><span className="block text-xs text-gray-400">{new Date(v.at).toLocaleString()} · {formatTime(videoDurationMs(v.doc))} · {v.doc.tracks.reduce((n, t) => n + t.clips.length, 0)} clips</span></span>
            <button type="button" className={ghost} onClick={() => onRestore(v)}>Restore</button>
          </li>
        ))}</ul>
        <p className="text-xs text-gray-400">Kept in this browser, on this device.</p>
      </div>
    </Modal>
  );
}
