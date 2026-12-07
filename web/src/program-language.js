import { programLanguageName } from './program-language-name.js';
export { programLanguageName };
import { StreamLanguage } from '@codemirror/language';
import { python } from '@codemirror/legacy-modes/mode/python';
import { javascript, typescript, json } from '@codemirror/legacy-modes/mode/javascript';
import { c, cpp, java, csharp, kotlin } from '@codemirror/legacy-modes/mode/clike';
import { go } from '@codemirror/legacy-modes/mode/go';
import { rust } from '@codemirror/legacy-modes/mode/rust';
import { shell } from '@codemirror/legacy-modes/mode/shell';
import { powerShell } from '@codemirror/legacy-modes/mode/powershell';
import { css, sCSS, less } from '@codemirror/legacy-modes/mode/css';
import { xml, html } from '@codemirror/legacy-modes/mode/xml';
import { yaml } from '@codemirror/legacy-modes/mode/yaml';
import { toml } from '@codemirror/legacy-modes/mode/toml';
import { r } from '@codemirror/legacy-modes/mode/r';
import { lua } from '@codemirror/legacy-modes/mode/lua';
import { standardSQL } from '@codemirror/legacy-modes/mode/sql';
import { ruby } from '@codemirror/legacy-modes/mode/ruby';
import { dockerFile } from '@codemirror/legacy-modes/mode/dockerfile';
import { cmake } from '@codemirror/legacy-modes/mode/cmake';

const modes = { python, javascript, typescript, json, c, cpp, java, csharp, kotlin, go, rust, shell, powerShell, css, sCSS, less, xml, html, yaml, toml, r, lua, standardSQL, ruby, dockerFile, cmake };
const languages = new Map();



export function programLanguage(path) {
  const name = programLanguageName(path);
  if (!name) return [];
  if (!languages.has(name)) languages.set(name, StreamLanguage.define(modes[name]));
  return languages.get(name);
}
