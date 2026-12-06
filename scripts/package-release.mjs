import assert from 'node:assert/strict';
import { cp, mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

const cwd=process.cwd(),out=path.join(cwd,'release'),dist=path.join(cwd,'dist');
const manifest=JSON.parse(await readFile(path.join(dist,'manifest.json'),'utf8'));
const pkg=JSON.parse(await readFile(path.join(cwd,'package.json'),'utf8'));
const version=manifest.version;
assert.equal(version,'1.3.1');
assert.equal(pkg.version,version);
assert.equal(manifest.name,'WhiteWolf');
assert.equal(manifest.manifest_version,3);
assert.deepEqual(manifest.permissions,['activeTab','scripting','storage']);
assert.deepEqual(manifest.optional_host_permissions,['https://x.com/*']);
assert.equal(manifest.host_permissions,undefined);
await mkdir(out,{recursive:true});
const checksums=[];
const listFiles=async(dir,prefix='')=>{
  const result=[];
  for(const entry of await readdir(dir,{withFileTypes:true})){
    const name=prefix+entry.name;
    if(entry.isDirectory()) result.push(...await listFiles(path.join(dir,entry.name),name+'/'));
    else if(entry.isFile()) result.push(name);
    else throw new Error('Unexpected build entry: '+name);
  }
  return result.sort();
};
const runtimeFiles=await listFiles(dist);
for(const required of ['manifest.json','index.html','background.js','x-page.js'])assert.ok(runtimeFiles.includes(required));
assert.ok(runtimeFiles.some(name=>name.startsWith('assets/')));
assert.ok(runtimeFiles.some(name=>name.startsWith('icons/')));
for(const platform of ['Windows','Mac']){
  const stage=await mkdtemp(path.join(tmpdir(),'whitewolf-package-'));
  const archiveName='WhiteWolf-'+version+'-'+platform+'-Chrome.zip';
  const archive=path.join(out,archiveName);
  try{
    await cp(dist,stage,{recursive:true});
    for(const file of ['LICENSE','THIRD_PARTY_NOTICES.txt','PRIVACY.md','ASSET-PROVENANCE.txt'])await cp(path.join(cwd,file),path.join(stage,file));
    const instructions=[
      'WhiteWolf '+version+' — '+platform+' Chrome 安装说明',
      '',
      platform==='Windows'?'右键 ZIP 文件，选择“全部解压”，保留在固定目录。':'双击 ZIP，将解压文件夹移至固定位置（例如“文稿”）。',
      '打开桌面 Chrome 120 或以上版本，访问 chrome://extensions。',
      '开启开发者模式，点击“加载已解压的扩展程序”，选择直接包含 manifest.json 的文件夹。',
      '确认版本 '+version+'，将 WhiteWolf 固定到工具栏，并在同一个 Chrome 配置中登录 X。',
      '升级时：暂停操作、关闭旧控制页、备份原目录；将新文件覆盖至原目录后重新加载扩展，不要卸载或换目录。',
      '项目源码：https://github.com/HazalRobert/WhiteWolf',
      '问题反馈：https://github.com/HazalRobert/WhiteWolf/issues',
      ''
    ].join('\n');
    await writeFile(path.join(stage,'INSTALL.zh-CN.txt'),instructions,'utf8');
    await rm(archive,{force:true});
    execFileSync('zip',['-q','-r',archive,'.'],{cwd:stage,stdio:'inherit'});
    execFileSync('unzip',['-tq',archive],{stdio:'inherit'});
    const names=execFileSync('unzip',['-Z1',archive],{encoding:'utf8'}).trim().split('\n').filter(name=>!name.endsWith('/'));
    for(const name of runtimeFiles){
      assert.ok(names.includes(name),'Missing runtime file '+name);
      const archived=execFileSync('unzip',['-p',archive,name],{maxBuffer:32*1024*1024});
      assert.deepEqual(archived,await readFile(path.join(dist,name)),'Changed runtime file '+name);
    }
    checksums.push(createHash('sha256').update(await readFile(archive)).digest('hex')+'  '+archiveName);
  } finally {await rm(stage,{recursive:true,force:true});}
}
await writeFile(path.join(out,'SHA256SUMS.txt'),checksums.join('\n')+'\n','utf8');
console.log(checksums.join('\n'));
