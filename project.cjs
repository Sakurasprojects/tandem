const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const limit = 2 * 1024 * 1024;
const ignored = new Set(['node_modules', 'vendor', 'dist', 'build', 'out', 'target', 'bin', 'obj', '__pycache__', 'venv', 'coverage']);
const binary = /\.(png|jpe?g|gif|webp|ico|bmp|tiff?|woff2?|ttf|otf|pdf|zip|gz|tar|7z|exe|dll|lib|pdb|bin|so|dylib|obj|pyc|jar|mp[34]|mov|wav|webm|db|sqlite3?|class|wasm|pak|glb|fbx|rbxl|rbxm)$/i;
const digest = data => crypto.createHash('sha256').update(data).digest('hex');

function parts(name) {
  if (typeof name !== 'string' || name.length > 2000) throw Error('Invalid file path.');
  const segments = name.split('/');
  for (const part of segments) {
    if (!part || part === '.' || part === '..' || /[\\<>:"|?*\x00-\x1f]|[ .]$/.test(part) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part))
      throw Error('Use a relative file name with valid Windows characters.');
  }
  return segments;
}
class Project {
  constructor(root) { this.root = root; this.versions = new Map(); this.saving = new Set(); }
  static async open(folder) { return new Project(await fs.realpath(folder)); }
  async resolve(name, creating = false) {
    const segments = parts(name);
    let absolute = this.root;
    for (const [index, segment] of segments.entries()) {
      absolute = path.join(absolute, segment);
      if (creating && index === segments.length - 1) break;
      const stat = await fs.lstat(absolute);
      if (stat.isSymbolicLink() || (index < segments.length - 1 && !stat.isDirectory())) throw Error('Linked paths are unavailable.');
    }
    return absolute;
  }
  async list() {
    const files = [];
    let scanned = 0, truncated = false;
    const walk = async (dir, prefix) => {
      if (truncated) return;
      const entries = await fs.readdir(dir, {withFileTypes: true});
      entries.sort((a,b) => a.name.localeCompare(b.name));
      for (const e of entries) {
        if (files.length >= 10000 || ++scanned > 40000) { truncated = true; break; }
        if (e.isSymbolicLink() || (e.name.startsWith('.') && !['.gitignore','.editorconfig','.gitattributes'].includes(e.name))) continue;
        const rel = prefix + e.name;
        if (e.isDirectory() && !ignored.has(e.name.toLowerCase())) {
          try { await walk(path.join(dir,e.name),rel + '/'); } catch (error) { if (!['EPERM','EACCES','ENOENT'].includes(error.code)) throw error; }
        } else if (e.isFile() && !binary.test(e.name)) files.push(rel);
      }
    };
    await walk(this.root, '');
    return {name:path.basename(this.root) || this.root, files, truncated};
  }
  async read(name) {
    const file = await this.resolve(name);
    const stat = await fs.stat(file);
    if (!stat.isFile() || stat.size > limit) throw Error('Open a UTF-8 text file smaller than 2 MB.');
    const data = await fs.readFile(file);
    if (data.includes(0)) throw Error('This file contains binary data.');
    let value;
    try { value = new TextDecoder('utf-8', {fatal:true}).decode(data); }
    catch { throw Error('This editor supports UTF-8 text files.'); }
    const eol = value.includes('\r\n') ? '\r\n' : '\n';
    this.versions.set(name, {hash:digest(data), bom:data.subarray(0,3).equals(Buffer.from([239,187,191])), eol});
    return value.replace(/\r\n?/g,'\n');
  }
  async save(name, value) {
    if (typeof value !== 'string' || Buffer.byteLength(value) > limit) throw Error('The file exceeds the 2 MB editing limit.');
    if (this.saving.has(name)) throw Error('A save is already in progress.');
    this.saving.add(name);
    let temp;
    try {
      const file = await this.resolve(name), version = this.versions.get(name);
      const current = await fs.readFile(file);
      if (!version || digest(current) !== version.hash) throw Error('The file changed on disk. Use Save a copy to keep your edits.');
      const data = Buffer.from((version.bom ? '\uFEFF' : '') + value.replace(/\n/g, version.eol));
      temp = path.join(path.dirname(file), '.tandem-' + crypto.randomUUID() + '.tmp');
      await fs.writeFile(temp, data, {flag:'wx', mode:(await fs.stat(file)).mode});
      if (digest(await fs.readFile(file)) !== version.hash) throw Error('The file changed while saving. Use Save a copy.');
      await fs.rename(temp,file);
      temp = null; version.hash = digest(data);
    } finally { this.saving.delete(name); if (temp) await fs.unlink(temp).catch(()=>{}); }
  }
  async create(name) {
    const file = await this.resolve(name, true);
    await fs.writeFile(file,'',{flag:'wx'});
  }
}
module.exports = {Project,limit};

