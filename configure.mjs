// Generate machine-local files only. Never read or change the global Pi profile.
import {access, copyFile, mkdir, readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const root = import.meta.dirname;
const file = (...parts) => join(root, ...parts);
const agent = file('agent');
const tmp = file('agent','web-tmp');
const json = (path, data) => writeFile(path, JSON.stringify(data,null,2)+'\n');
const node = process.execPath;
if (+process.versions.node.split('.')[0] < 24) throw Error('Use Node.js 24 or later.');
await access(file('node_modules','@earendil-works','pi-coding-agent','dist','cli.js'));
await mkdir(tmp,{recursive:true});
const cfg = JSON.parse(await readFile(file('profile','models.json'),'utf8'));
const browser = file('browser');
const mcp = {autoEnableCodemode:false,mcpServers:{web:{
  // Explicit argv keeps a space in the scoped temp path intact even when Node
  // propagates permission flags to children via NODE_OPTIONS on Windows.
  command:node, args:['--permission','--allow-fs-read=*',`--allow-fs-write=${tmp}`,
                      '--allow-child-process',file('browser','server.mjs')], cwd:browser,
  env:{TEMP:tmp,TMP:tmp,TMPDIR:tmp}, timeout:35,
  exposure:'hidden', toolExposure:{browser:'direct'}
}}};
for(const size of [120000,130000,131072,200000,224000,260000]) {
  const dir = size===131072 ? agent : join(agent,'contexts',String(size));
  await mkdir(dir,{recursive:true});
  const model=cfg.providers.bxd.models[0];
  model.contextWindow=size;
  model.name=`Muse Glimmer 1.5 30B · ${size}`;
  await json(join(dir,'models.json'),cfg);
  await json(join(dir,'mcp.json'),mcp);
  for(const name of ['SYSTEM.md','settings.json']) await copyFile(file('profile',name),join(dir,name));
}
await writeFile(file('bin','context-url'),pathToFileURL(file('bin','context.mjs')).href+'\n');
await json(file('bridge','provider.json'),{
  id:'pi-muse',displayName:'Pi · Muse Lite',command:node,args:[file('bridge','bb.mjs')],
  permissionCli:{insertAfterArgs:1,workspaceWrite:['--workspace'],full:['--full']},
  nativeReasoning:{configId:'thought_level',supportedLevels:['low','medium','high'],defaultLevel:'low'},
  supportsManualCompaction:true
});
console.log('Configured local profile and bridge/provider.json. Launch bin\\pi-muse.cmd from a trusted directory.');
