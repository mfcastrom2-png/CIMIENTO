import React, { useEffect, useRef, useState } from 'react';
import {
  Bold,
  Italic,
  Underline,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  List,
  ListOrdered,
  Undo2,
  Redo2,
  Heading2,
  Heading3,
  RemoveFormatting,
  Code2,
  ChevronDown
} from 'lucide-react';
import { sanitizePreviewHtml } from '../../utils/htmlSanitizer';
import { VariablePlantillaContrato } from '../../utils/contratacionUtils';

interface RichTextLegalEditorProps {
  value: string;
  onChange: (htmlSanitizado: string) => void;
  variables?: VariablePlantillaContrato[];
  readOnly?: boolean;
  minHeightClass?: string;
  placeholder?: string;
  ariaLabel?: string;
}

export const RichTextLegalEditor: React.FC<RichTextLegalEditorProps> = ({
  value,
  onChange,
  variables = [],
  readOnly = false,
  minHeightClass = 'min-h-[420px]',
  placeholder = 'Redacte el texto legal del documento aquí...',
  ariaLabel = 'Editor visual de documento legal'
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastHtmlRef = useRef<string>(value);
  const [mostrarVariables, setMostrarVariables] = useState(false);
  const [grupoActivo, setGrupoActivo] = useState<'Empleador' | 'Trabajador' | 'Condiciones' | 'Contrato'>('Empleador');

  // Sincronizar cambios externos (ej. al cambiar de plantilla o restablecer base legal)
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const seguro = sanitizePreviewHtml(value || '');
    if (seguro !== lastHtmlRef.current && el.innerHTML !== seguro) {
      el.innerHTML = seguro;
      lastHtmlRef.current = seguro;
    }
  }, [value]);

  const emitirCambio = () => {
    const el = editorRef.current;
    if (!el || readOnly) return;
    const limpio = sanitizePreviewHtml(el.innerHTML);
    lastHtmlRef.current = limpio;
    onChange(limpio);
  };

  const ejecutarComando = (command: string, commandValue?: string) => {
    if (readOnly) return;
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    try {
      document.execCommand(command, false, commandValue);
      emitirCambio();
    } catch {
      // Ignorar comandos no soportados en el navegador
    }
  };

  const insertarVariable = (token: string) => {
    if (readOnly) return;
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    try {
      const ok = document.execCommand('insertText', false, token);
      if (!ok) {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const range = sel.getRangeAt(0);
          range.deleteContents();
          range.insertNode(document.createTextNode(token));
          range.collapse(false);
        } else {
          el.appendChild(document.createTextNode(` ${token}`));
        }
      }
    } catch {
      el.appendChild(document.createTextNode(` ${token}`));
    }
    emitirCambio();
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (readOnly) return;
    e.preventDefault();
    const html = e.clipboardData.getData('text/html');
    const text = e.clipboardData.getData('text/plain');
    if (html) {
      const limpio = sanitizePreviewHtml(html);
      try {
        document.execCommand('insertHTML', false, limpio);
      } catch {
        document.execCommand('insertText', false, text);
      }
    } else if (text) {
      document.execCommand('insertText', false, text);
    }
    emitirCambio();
  };

  const grupos: Array<'Empleador' | 'Trabajador' | 'Condiciones' | 'Contrato'> = [
    'Empleador',
    'Trabajador',
    'Condiciones',
    'Contrato'
  ];

  const variablesFiltradas = variables.filter(v => v.grupo === grupoActivo);

  const btnToolbar =
    'min-w-[34px] h-8 px-1.5 rounded-md text-slate-700 hover:bg-slate-200/70 hover:text-[#18235C] flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer';

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
      {/* Barra de herramientas WYSIWYG */}
      {!readOnly && (
        <div className="bg-slate-50 border-b border-slate-200 px-2.5 py-2 flex flex-wrap items-center gap-1">
          <button
            type="button"
            onMouseDown={e => e.preventDefault()}
            onClick={() => ejecutarComando('bold')}
            className={btnToolbar}
            title="Negrita"
            aria-label="Negrita"
          >
            <Bold className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={e => e.preventDefault()}
            onClick={() => ejecutarComando('italic')}
            className={btnToolbar}
            title="Cursiva"
            aria-label="Cursiva"
          >
            <Italic className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={e => e.preventDefault()}
            onClick={() => ejecutarComando('underline')}
            className={btnToolbar}
            title="Subrayado"
            aria-label="Subrayado"
          >
            <Underline className="w-4 h-4" />
          </button>

          <span className="w-px h-5 bg-slate-200 mx-1" aria-hidden="true" />

          <button
            type="button"
            onMouseDown={e => e.preventDefault()}
            onClick={() => ejecutarComando('formatBlock', '<h2>')}
            className={btnToolbar}
            title="Título de documento"
            aria-label="Título principal"
          >
            <Heading2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={e => e.preventDefault()}
            onClick={() => ejecutarComando('formatBlock', '<h3>')}
            className={btnToolbar}
            title="Subtítulo de cláusula"
            aria-label="Subtítulo"
          >
            <Heading3 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={e => e.preventDefault()}
            onClick={() => ejecutarComando('formatBlock', '<p>')}
            className={`${btnToolbar} text-xs font-semibold`}
            title="Párrafo normal"
            aria-label="Párrafo normal"
          >
            P
          </button>

          <span className="w-px h-5 bg-slate-200 mx-1" aria-hidden="true" />

          <button
            type="button"
            onMouseDown={e => e.preventDefault()}
            onClick={() => ejecutarComando('justifyLeft')}
            className={btnToolbar}
            title="Alinear a la izquierda"
            aria-label="Alinear a la izquierda"
          >
            <AlignLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={e => e.preventDefault()}
            onClick={() => ejecutarComando('justifyCenter')}
            className={btnToolbar}
            title="Centrar"
            aria-label="Centrar"
          >
            <AlignCenter className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={e => e.preventDefault()}
            onClick={() => ejecutarComando('justifyRight')}
            className={btnToolbar}
            title="Alinear a la derecha"
            aria-label="Alinear a la derecha"
          >
            <AlignRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={e => e.preventDefault()}
            onClick={() => ejecutarComando('justifyFull')}
            className={btnToolbar}
            title="Justificar texto"
            aria-label="Justificar texto"
          >
            <AlignJustify className="w-4 h-4" />
          </button>

          <span className="w-px h-5 bg-slate-200 mx-1" aria-hidden="true" />

          <button
            type="button"
            onMouseDown={e => e.preventDefault()}
            onClick={() => ejecutarComando('insertUnorderedList')}
            className={btnToolbar}
            title="Lista con viñetas"
            aria-label="Lista con viñetas"
          >
            <List className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={e => e.preventDefault()}
            onClick={() => ejecutarComando('insertOrderedList')}
            className={btnToolbar}
            title="Lista numerada"
            aria-label="Lista numerada"
          >
            <ListOrdered className="w-4 h-4" />
          </button>

          <span className="w-px h-5 bg-slate-200 mx-1" aria-hidden="true" />

          <button
            type="button"
            onMouseDown={e => e.preventDefault()}
            onClick={() => ejecutarComando('undo')}
            className={btnToolbar}
            title="Deshacer"
            aria-label="Deshacer"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={e => e.preventDefault()}
            onClick={() => ejecutarComando('redo')}
            className={btnToolbar}
            title="Rehacer"
            aria-label="Rehacer"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={e => e.preventDefault()}
            onClick={() => ejecutarComando('removeFormat')}
            className={btnToolbar}
            title="Limpiar formato"
            aria-label="Limpiar formato"
          >
            <RemoveFormatting className="w-4 h-4" />
          </button>

          {variables.length > 0 && (
            <div className="ml-auto">
              <button
                type="button"
                onClick={() => setMostrarVariables(prev => !prev)}
                className={`h-8 px-2.5 rounded-md text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                  mostrarVariables
                    ? 'bg-[#18235C] text-white'
                    : 'bg-white border border-slate-200 text-[#18235C] hover:bg-slate-100'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>Variables</span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${mostrarVariables ? 'rotate-180' : ''}`} />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Panel desplegable de variables dinámicas */}
      {!readOnly && variables.length > 0 && mostrarVariables && (
        <div className="bg-slate-50/70 border-b border-slate-200 px-3 py-2.5 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {grupos.map(g => (
              <button
                key={g}
                type="button"
                onClick={() => setGrupoActivo(g)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  grupoActivo === g
                    ? 'bg-white text-[#18235C] border border-[#8FA7D6]'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50 border border-transparent'
                }`}
              >
                {g}
              </button>
            ))}
            <span className="text-[11px] text-slate-500 ml-auto hidden sm:inline">
              Haz clic en un campo para insertarlo donde está el cursor
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {variablesFiltradas.map(v => (
              <button
                key={v.token}
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => insertarVariable(v.token)}
                title={`Ejemplo: ${v.ejemplo}`}
                className="px-2 py-1 rounded-md bg-white border border-slate-200 hover:border-[#18235C] text-[11px] font-medium text-slate-700 hover:text-[#18235C] transition-colors cursor-pointer whitespace-nowrap"
              >
                {v.etiqueta} <span className="font-mono text-[10px] text-slate-400">{v.token}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Lienzo editable */}
      <div
        ref={editorRef}
        contentEditable={!readOnly}
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={ariaLabel}
        data-placeholder={placeholder}
        onInput={emitirCambio}
        onBlur={emitirCambio}
        onPaste={handlePaste}
        className={`flex-1 w-full p-5 sm:p-6 bg-white text-[13.5px] leading-[1.65] text-slate-800 focus:outline-none overflow-y-auto ${minHeightClass} [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-[#18235C] [&_h2]:mb-3 [&_h3]:text-sm [&_h3]:font-bold [&_h3]:text-[#18235C] [&_h3]:mt-4 [&_h3]:mb-2 [&_p]:mb-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:mb-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:mb-3`}
      />
    </div>
  );
};
