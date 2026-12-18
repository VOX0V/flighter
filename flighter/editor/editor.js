// YAML editor (CodeMirror 6). Bundled by esbuild during the Docker build
// (npm run build:editor) into admin/public/vendor/editor.js, exposed as the
// global FlighterEditor.
import { EditorView, basicSetup } from 'codemirror';
import { EditorState } from '@codemirror/state';
import { keymap } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { yaml } from '@codemirror/lang-yaml';
import { lintGutter, setDiagnostics } from '@codemirror/lint';
import { oneDark } from '@codemirror/theme-one-dark';

const layout = EditorView.theme({
    '&': { height: '100%', fontSize: '14px' },
    '.cm-scroller': { fontFamily: "'Courier New', Courier, monospace", overflow: 'auto' },
}, { dark: true });

/**
 * Creates a YAML editor inside `parent`.
 * options: { doc, readOnly, onChange(text), onSave() }
 */
function createEditor(parent, options) {
    const extensions = [
        basicSetup,
        yaml(),
        lintGutter(),
        oneDark,
        layout,
        keymap.of([
            indentWithTab,
            {
                key: 'Mod-s',
                preventDefault: true,
                run: () => {
                    if (options.onSave) options.onSave();
                    return true;
                },
            },
        ]),
        EditorView.updateListener.of((update) => {
            if (update.docChanged && options.onChange) options.onChange(update.state.doc.toString());
        }),
    ];
    if (options.readOnly) extensions.push(EditorState.readOnly.of(true));

    const view = new EditorView({
        parent,
        state: EditorState.create({ doc: options.doc || '', extensions }),
    });

    return {
        getText: () => view.state.doc.toString(),

        setText(text) {
            view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
        },

        /** Shows error markers: errors is a list of { line, column, message } (1-based). */
        setErrors(errors) {
            const doc = view.state.doc;
            const diagnostics = errors.map((error) => {
                const line = doc.line(Math.min(Math.max(error.line || 1, 1), doc.lines));
                const from = Math.min(line.from + Math.max((error.column || 1) - 1, 0), line.to);
                return { from, to: Math.max(line.to, from), severity: 'error', message: error.message };
            });
            view.dispatch(setDiagnostics(view.state, diagnostics));
        },

        goToLine(number) {
            const line = view.state.doc.line(Math.min(Math.max(number, 1), view.state.doc.lines));
            view.dispatch({ selection: { anchor: line.from }, scrollIntoView: true });
            view.focus();
        },

        focus: () => view.focus(),
    };
}

export { createEditor };
