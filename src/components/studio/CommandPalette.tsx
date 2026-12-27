import { useEffect, useRef, useState } from 'react';

export interface Command { id: string; label: string; hint: string; run: () => void }

export function CommandPalette({ commands }: { commands: Command[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const found = commands.filter((c) => c.label.toLowerCase().includes(query.trim().toLowerCase()));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'k') return;
      e.preventDefault();
      const d = dialog.current!;
      if (d.open) return d.close();
      setQuery('');
      setIndex(0);
      d.showModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const run = (command?: Command) => {
    if (!command) return;
    dialog.current?.close();
    command.run();
  };

  return (
    <dialog ref={dialog} className="command-palette" aria-label="Search and go to">
      <input
        autoFocus
        value={query}
        placeholder="Search pages and projects"
        aria-label="Search pages and projects"
        aria-controls="command-list"
        aria-activedescendant={found[index] ? `cmd-${found[index].id}` : undefined}
        onChange={(e) => { setQuery(e.target.value); setIndex(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const step = e.key === 'ArrowDown' ? 1 : -1;
            setIndex((i) => (i + step + found.length) % (found.length || 1));
          }
          if (e.key === 'Enter') run(found[index]);
        }}
        className="w-full bg-transparent border-b border-hairline px-5 py-4 text-sm outline-none"
      />
      <ul id="command-list" role="listbox" className="max-h-80 overflow-y-auto py-2">
        {found.map((c, i) => (
          <li key={c.id} id={`cmd-${c.id}`} role="option" aria-selected={i === index}>
            <button type="button" tabIndex={-1} onMouseEnter={() => setIndex(i)} onClick={() => run(c)}
              className={`w-full flex justify-between gap-4 px-5 py-2.5 text-sm text-left ${i === index ? 'nav-active' : 'text-ivory-muted'}`}>
              <span className="truncate">{c.label}</span>
              <span className="text-ivory-dim text-xs shrink-0">{c.hint}</span>
            </button>
          </li>
        ))}
        {found.length === 0 && <li className="px-5 py-3 text-sm text-ivory-dim">No matching page or project</li>}
      </ul>
    </dialog>
  );
}
