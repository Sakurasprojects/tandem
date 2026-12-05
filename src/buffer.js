import * as Y from 'yjs';
import {Awareness,encodeAwarenessUpdate,applyAwarenessUpdate,removeAwarenessStates} from 'y-protocols/awareness';
import {yCollab,yUndoManagerKeymap} from 'y-codemirror.next';
import {EditorState,Prec} from '@codemirror/state';
import {EditorView,lineNumbers,highlightActiveLine,highlightActiveLineGutter,drawSelection,keymap,highlightSpecialChars,rectangularSelection} from '@codemirror/view';
import {defaultKeymap,indentWithTab} from '@codemirror/commands';
import {searchKeymap,highlightSelectionMatches} from '@codemirror/search';
import {bracketMatching,indentOnInput,foldGutter,foldKeymap,StreamLanguage} from '@codemirror/language';
import {closeBrackets,autocompletion,completionKeymap,closeBracketsKeymap} from '@codemirror/autocomplete';
import {oneDark} from '@codemirror/theme-one-dark';
import {javascript} from '@codemirror/lang-javascript';
import {python} from '@codemirror/lang-python';
import {html} from '@codemirror/lang-html';
import {css} from '@codemirror/lang-css';
import {json} from '@codemirror/lang-json';
import {markdown} from '@codemirror/lang-markdown';
import {cpp} from '@codemirror/lang-cpp';
import {java} from '@codemirror/lang-java';
import {rust} from '@codemirror/lang-rust';
import {sql} from '@codemirror/lang-sql';
import {lua} from '@codemirror/legacy-modes/mode/lua';
import {csharp} from '@codemirror/legacy-modes/mode/clike';
import {shell} from '@codemirror/legacy-modes/mode/shell';
import {yaml} from '@codemirror/legacy-modes/mode/yaml';
import {go} from '@codemirror/legacy-modes/mode/go';
import {powerShell} from '@codemirror/legacy-modes/mode/powershell';
import {toml} from '@codemirror/legacy-modes/mode/toml';
import {properties} from '@codemirror/legacy-modes/mode/properties';
import {dockerFile} from '@codemirror/legacy-modes/mode/dockerfile';
import {xml} from '@codemirror/legacy-modes/mode/xml';
import {ruby} from '@codemirror/legacy-modes/mode/ruby';
import {swift} from '@codemirror/legacy-modes/mode/swift';
import {kotlin,shader} from '@codemirror/legacy-modes/mode/clike';
import {HighlightStyle,syntaxHighlighting} from '@codemirror/language';
import {tags as t} from '@lezer/highlight';
// Vivid syntax colors, layered above One Dark so every token class gets a distinct color.
const vivid=HighlightStyle.define([
  {tag:[t.keyword,t.controlKeyword,t.moduleKeyword,t.operatorKeyword,t.definitionKeyword,t.modifier],color:'#ff79c6',fontWeight:'600'},
  {tag:[t.string,t.special(t.string),t.regexp,t.character],color:'#a5e844'},
  {tag:[t.number,t.bool,t.null,t.atom],color:'#ff9e64'},
  {tag:[t.comment,t.lineComment,t.blockComment,t.docComment],color:'#7a88a8',fontStyle:'italic'},
  {tag:[t.function(t.variableName),t.function(t.propertyName),t.function(t.definition(t.variableName))],color:'#5fd7ff'},
  {tag:[t.definition(t.variableName),t.definition(t.propertyName)],color:'#ffd866'},
  {tag:[t.typeName,t.className,t.namespace,t.standard(t.typeName)],color:'#4ff0c8'},
  {tag:[t.propertyName,t.attributeName],color:'#82aaff'},
  {tag:[t.variableName],color:'#e6e1ff'},
  {tag:[t.self,t.special(t.variableName),t.constant(t.variableName)],color:'#ff6e8a',fontStyle:'italic'},
  {tag:[t.operator,t.punctuation,t.separator],color:'#c3bfd6'},
  {tag:[t.bracket,t.paren,t.squareBracket,t.brace,t.angleBracket],color:'#ffcf5c'},
  {tag:[t.tagName],color:'#ff6b81'},{tag:[t.attributeValue],color:'#a5e844'},
  {tag:[t.heading],color:'#ff79c6',fontWeight:'700'},{tag:[t.emphasis],fontStyle:'italic'},{tag:[t.strong],fontWeight:'700'},
  {tag:[t.link,t.url],color:'#5fd7ff',textDecoration:'underline'},{tag:[t.meta,t.annotation,t.processingInstruction],color:'#c792ea'},
  {tag:[t.invalid],color:'#ff5555'}
]);
const langs=new Map();
function register(ext,name,mark,color,syntax){for(const x of ext.split(' '))langs.set(x,{name,mark,color,syntax});}
register('js jsx mjs cjs','JavaScript','JS','#efcd84',()=>javascript({jsx:true}));
register('ts tsx mts cts','TypeScript','TS','#87b8ef',()=>javascript({typescript:true,jsx:true}));
register('luau lua','Lua','Lu','#9caded',()=>StreamLanguage.define(lua));
register('py pyw','Python','Py','#9fc6e8',python);
register('css','CSS','#','#c6a9ef',css);register('html htm','HTML','<>','#f2a88f',html);
register('md markdown','Markdown','M↓','#9ab7d4',markdown);register('json','JSON','{}','#d8bc8f',json);
register('c cc cpp cxx h hpp','C / C++','C','#a6bfe3',cpp);
register('cs','C#','C#','#a9c897',()=>StreamLanguage.define(csharp));
register('rs','Rust','Rs','#e4b494',rust);register('java','Java','Ja','#e6a698',java);
register('sql','SQL','Sq','#a1c8b3',sql);register('yaml yml','YAML','Y','#d79d9a',()=>StreamLanguage.define(yaml));
register('sh bash zsh','Shell','$','#a4ccb0',()=>StreamLanguage.define(shell));
register('go','Go','Go','#7fd3e6',()=>StreamLanguage.define(go));
register('ps1 psm1 psd1','PowerShell','PS','#7aa7e8',()=>StreamLanguage.define(powerShell));
register('toml','TOML','T','#d4a26f',()=>StreamLanguage.define(toml));
register('ini cfg conf properties env','Config','=','#b9b3a0',()=>StreamLanguage.define(properties));
register('dockerfile','Dockerfile','D','#6fb6e8',()=>StreamLanguage.define(dockerFile));
register('xml svg xaml csproj vcxproj plist','XML','<>','#e8a87c',()=>StreamLanguage.define(xml));
register('rb','Ruby','Rb','#e87c7c',()=>StreamLanguage.define(ruby));
register('swift','Swift','Sw','#f0a070',()=>StreamLanguage.define(swift));
register('kt kts','Kotlin','Kt','#b39cf0',()=>StreamLanguage.define(kotlin));
register('hlsl glsl shader frag vert fx','Shader','Fx','#9fe0a8',()=>StreamLanguage.define(shader));
register('vue svelte php','HTML','<>','#f2a88f',html);
export const language=path=>langs.get(path.split('/').pop().toLowerCase()==='dockerfile'?'dockerfile':path.split('.').pop().toLowerCase()) || {name:'Plain text',mark:'≡',color:'#b2aebe',syntax:()=>[]};
const theme=EditorView.theme({
  '&':{backgroundColor:'#191a20',color:'#d8d6e0'},'.cm-gutters':{backgroundColor:'#191a20',border:'none',color:'#777482'},
  '.cm-activeLine':{backgroundColor:'#25232c'},'.cm-activeLineGutter':{backgroundColor:'#25232c',color:'#c2b9d1'},
  '.cm-cursor':{borderLeftColor:'#d6c6ff'},'&.cm-focused .cm-selectionBackground, .cm-selectionBackground':{backgroundColor:'#4b405e'},
  '.cm-matchingBracket':{outline:'1px solid #87759d'}
},{dark:true});

export class BufferDoc{
  constructor(path,initial,events){
    this.path=path;this.doc=new Y.Doc();this.text=this.doc.getText('source');
    if(typeof initial==='string')this.text.insert(0,initial);else Y.applyUpdate(this.doc,initial);
    this.saved=this.text.toString();this.dirty=false;this.events=events;
    this.bufferId=crypto.randomUUID();this.editCount=0;
    this.undo=new Y.UndoManager(this.text,{trackedOrigins:new Set(['mcp'])});
    this.awareness=new Awareness(this.doc);
    this.doc.on('update',(update,origin)=>{
      this.editCount++;
      const dirty=this.text.toString()!==this.saved;
      if(dirty!==this.dirty){this.dirty=dirty;events.dirty();}
      if(origin!=='peer')events.edit(update);
    });
    this.awareness.on('update',({added,updated,removed},origin)=>{
      if(origin==='local')events.presence(encodeAwarenessUpdate(this.awareness,[...added,...updated,...removed]));
    });
  }
  user(name,guest){this.awareness.setLocalStateField('user',{name,color:guest?'#79cbb8':'#b8a2f1',colorLight:guest?'#79cbb833':'#b8a2f133'});}
  clearPeer(){removeAwarenessStates(this.awareness,[...this.awareness.getStates().keys()].filter(x=>x!==this.doc.clientID),'peer');}
  snapshot(){return Y.encodeStateAsUpdate(this.doc);}
  apply(data){Y.applyUpdate(this.doc,data,'peer');}
  presence(data){applyAwarenessUpdate(this.awareness,data,'peer');}
  attach(parent,onCursor){
    const state=EditorState.create({doc:this.text.toString(),selection:{anchor:Math.min(this.position||0,this.text.length)},extensions:[
      lineNumbers(),highlightActiveLineGutter(),highlightSpecialChars(),foldGutter(),drawSelection(),rectangularSelection(),
      indentOnInput(),bracketMatching(),closeBrackets(),autocompletion(),highlightActiveLine(),highlightSelectionMatches(),
      Prec.highest(keymap.of(yUndoManagerKeymap)),keymap.of([...closeBracketsKeymap,...completionKeymap,...searchKeymap,...foldKeymap,...defaultKeymap,indentWithTab]),
      language(this.path).syntax(),oneDark,Prec.high(syntaxHighlighting(vivid)),theme,yCollab(this.text,this.awareness,{undoManager:this.undo}),
      EditorView.contentAttributes.of({'aria-label':'Code editor'}),EditorView.updateListener.of(u=>{if(u.selectionSet || u.docChanged)onCursor(u.state);})
    ]});
    const view=new EditorView({state,parent});
    view.scrollDOM.scrollTop=this.scroll||0;onCursor(state);return view;
  }
  destroy(){this.awareness.destroy();this.undo.destroy();this.doc.destroy();}
}

