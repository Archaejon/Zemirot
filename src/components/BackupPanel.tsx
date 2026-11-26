import { useRef, useState, type ChangeEvent } from "react";
import {
  backupFileName,
  describeImport,
  parseBackup,
  type Backup,
  type ImportSummary,
} from "../lib/backup";

interface BackupPanelProps {
  /** Build a backup of everything stored on this computer. */
  onExport: () => Backup;
  /** Merge a parsed backup into the app and report what changed. */
  onImport: (backup: Backup) => ImportSummary;
}

type Status = { kind: "done" | "error"; text: string } | null;

/** Export and import one JSON file with added songs, lists, and preferences. */
export function BackupPanel({ onExport, onImport }: BackupPanelProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<Status>(null);

  const exportFile = () => {
    const blob = new Blob([JSON.stringify(onExport(), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = backupFileName();
    document.body.append(link);
    link.click();
    link.remove();
    // Give the download a moment to start before the URL goes away.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus({ kind: "done", text: "Backup saved. Keep the file somewhere safe." });
  };

  const importFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    let text: string;
    try {
      text = await file.text();
    } catch {
      setStatus({ kind: "error", text: "That file could not be read." });
      return;
    }
    const parsed = parseBackup(text);
    if (!parsed.ok) {
      setStatus({ kind: "error", text: parsed.error });
      return;
    }
    setStatus({ kind: "done", text: describeImport(onImport(parsed.backup)) });
  };

  return (
    <div className="backup-panel">
      <p className="backup-panel-title">Backup</p>
      <p className="backup-panel-note">
        Lists and added songs live only on this computer. Save a copy, or bring one back; importing
        adds to what is here and never removes anything.
      </p>
      <div className="backup-panel-actions">
        <button type="button" className="button" onClick={exportFile}>
          Export
        </button>
        <button type="button" className="button" onClick={() => fileInput.current?.click()}>
          Import…
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(event) => void importFile(event)}
        />
      </div>
      {status && (
        <p
          className={status.kind === "error" ? "setlist-picker-error" : "backup-panel-done"}
          role={status.kind === "error" ? "alert" : "status"}
        >
          {status.text}
        </p>
      )}
    </div>
  );
}
