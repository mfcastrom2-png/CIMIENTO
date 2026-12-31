import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CornerDownLeft, Search, X } from 'lucide-react';
import { NavItem, normalizeText, normalizeViewRoute } from './navigationConfig';

interface CommandPaletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: Array<NavItem & { categoryLabel: string }>;
  currentView: string;
  onSelect: (view: string) => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  isOpen,
  onClose,
  items,
  currentView,
  onSelect
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = normalizeText(query);
    if (!q) return items;
    return items.filter(
      item =>
        normalizeText(item.label).includes(q) ||
        normalizeText(item.categoryLabel).includes(q) ||
        normalizeText(item.description).includes(q)
    );
  }, [items, query]);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [isOpen]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex(prev => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex(prev =>
          filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
        );
      } else if (e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        onSelect(filtered[activeIndex].view);
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, filtered, activeIndex, onSelect, onClose]);

  if (!isOpen) return null;

  const currentNorm = normalizeViewRoute(currentView);

  return (
    <div
      className="fixed inset-0 z-[70] bg-[#101740]/55 backdrop-blur-xs flex items-start justify-center pt-[10vh] px-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Buscador rápido de módulos"
    >
      <div
        className="w-full max-w-xl bg-white rounded-2xl border border-[#8FA7D6] shadow-2xl overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200">
          <Search className="w-4 h-4 text-[#18235C] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Ir a módulo (ej. nómina, vacaciones, otrosí, capacitaciones)..."
            className="flex-1 text-sm text-[#18235C] placeholder:text-slate-400 focus:outline-none bg-transparent"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar buscador"
            className="p-1 rounded-lg text-slate-400 hover:text-[#18235C] hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No se encontraron módulos para “{query}”.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === activeIndex;
              const isCurrent = normalizeViewRoute(item.view) === currentNorm;
              return (
                <button
                  key={`${item.categoryLabel}-${item.id}`}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    onSelect(item.view);
                    onClose();
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#18235C] text-white'
                      : 'text-[#282829] hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-white/15 text-[#00FF00]'
                          : 'bg-[#18235C]/5 text-[#18235C]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold truncate">{item.label}</span>
                        {isCurrent && (
                          <span
                            className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase ${
                              isSelected ? 'bg-white/20 text-white' : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            Actual
                          </span>
                        )}
                      </div>
                      <div
                        className={`text-[11px] truncate ${
                          isSelected ? 'text-[#8FA7D6]' : 'text-slate-500'
                        }`}
                      >
                        {item.categoryLabel} · {item.description}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {item.badge !== undefined && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                          item.badgeTone === 'alert'
                            ? 'bg-[#00FF00] text-[#18235C]'
                            : isSelected
                            ? 'bg-white/15 text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                    <ArrowRight
                      className={`w-3.5 h-3.5 ${isSelected ? 'text-[#00FF00]' : 'text-slate-300'}`}
                    />
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-500">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <CornerDownLeft className="w-3 h-3" /> Ir al módulo
            </span>
            <span>↑↓ Navegar</span>
            <span>Esc Cerrar</span>
          </div>
          <span className="font-semibold text-[#18235C]">{filtered.length} opciones</span>
        </div>
      </div>
    </div>
  );
};
