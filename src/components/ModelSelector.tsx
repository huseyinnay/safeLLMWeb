import { useEffect, useRef, useState } from 'react';
import type { ModelCatalog } from '../types/models';

interface ModelSelectorProps {
  catalog: ModelCatalog | null;
  isAdmin: boolean;
  onSelectModel: (filename: string) => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  const mb = bytes / (1024 * 1024);
  return `${Math.round(mb)} MB`;
}

export function ModelSelector({ catalog, isAdmin, onSelectModel }: ModelSelectorProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const isSwitching = catalog?.engine_state === 'switching' || catalog?.engine_state === 'starting';
  const activeName = catalog?.active_model || 'Model yükleniyor...';
  const canOpenDropdown = isAdmin && !!catalog && catalog.can_switch && !isSwitching;

  const handleChoose = (filename: string) => {
    setOpen(false);
    if (filename === catalog?.active_model || isSwitching) return;
    onSelectModel(filename);
  };

  return (
    <div className="model-selector-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`model-pill-btn${isSwitching ? ' switching' : ''}${canOpenDropdown ? ' interactive' : ''}`}
        onClick={() => {
          if (canOpenDropdown) setOpen((v) => !v);
        }}
        title={
          isSwitching
            ? `Model değiştiriliyor: ${catalog?.target_model || activeName}`
            : isAdmin
              ? 'Aktif GGUF modelini değiştirmek için tıklayın'
              : 'Yönetici tarafından aktif edilen yerel GGUF model'
        }
      >
        {isSwitching ? <span className="model-spinner" aria-hidden="true" /> : <span className="model-live-dot" />}
        <span className="model-pill-text">
          {isSwitching ? `Yükleniyor: ${catalog?.target_model || activeName}` : activeName}
        </span>
        {canOpenDropdown && (
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.3"
            style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s ease', flexShrink: 0 }}
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        )}
      </button>

      {open && catalog && (
        <div className="model-dropdown" role="menu" aria-label="Yerel GGUF Modelleri">
          <div className="model-dropdown-head">
            <span>Yerel GGUF Modelleri ({catalog.models.length})</span>
            <span className="model-dropdown-sub">Admin Seçimi</span>
          </div>

          <div className="model-dropdown-list">
            {catalog.models.length === 0 ? (
              <div className="model-dropdown-empty">/models klasöründe doğrulanmış .gguf dosyası bulunamadı.</div>
            ) : (
              catalog.models.map((m) => (
                <button
                  key={m.filename}
                  type="button"
                  role="menuitem"
                  className={`model-option${m.active ? ' active' : ''}`}
                  onClick={() => handleChoose(m.filename)}
                >
                  <div className="model-option-main">
                    <span className="model-option-file">{m.filename}</span>
                    <span className="model-option-meta">
                      {m.architecture ? `${m.architecture} • ` : ''}
                      {formatBytes(m.size_bytes)}
                    </span>
                  </div>
                  {m.active && <span className="model-active-tag">Aktif</span>}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
