import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRegions} from '../server/regions.mjs';

function folder(t){
  const path=mkdtempSync(join(tmpdir(),'falcon-regions-'));
  t.after(()=>rmSync(path,{recursive:true,force:true}));
  return path;
}
const country=id=>0xffff00+id;
function dat(edition,rows){
  const body=Buffer.alloc(rows.length*6);
  rows.forEach((pair,i)=>pair.forEach((node,k)=>body.writeUIntLE(node,i*6+3*k,3)));
  const end=Buffer.from([255,255,255,edition,0,0,0]);
  end.writeUIntLE(rows.length,4,3);
  return Buffer.concat([body,Buffer.from('\0\0\0GeoLite2 Country 20240402'),end]);
}

test('local country tables support compressed, expanded and mapped addresses',t=>{
  const path=folder(t);
  writeFileSync(join(path,'GeoIP.dat'),dat(1,[[1,country(111)],[country(225),country(77)]]));
  writeFileSync(join(path,'GeoIPv6.dat'),dat(12,[[1,country(0)],[2,country(0)],[country(0),country(56)]]));
  const lookup=createRegions(path);
  assert.ok(lookup.ipv4&&lookup.ipv6);
  for(const ip of ['8.8.8.8','::ffff:8.8.8.8','::FFFF:0808:0808','0:0:0:0:0:ffff:808:808'])
    assert.equal(lookup(ip),'US');
  assert.equal(lookup('81.2.69.142'),'GB');
  assert.equal(lookup('202.12.27.33'),'JP');
  for(const ip of ['2a00::1','2A00:0:0:0:0:0:0:1','2a00::8.8.8.8'])assert.equal(lookup(ip),'DE');
});

test('addresses must be public IP literals, never a request, hostname, URL or proxy chain',t=>{
  const path=folder(t);
  for(const [name,edition] of [['GeoIP',1],['GeoIPv6',12]])
    writeFileSync(join(path,name+'.dat'),dat(edition,[[country(225),country(225)]]));
  const lookup=createRegions(path);
  for(const address of [null,undefined,8,{},['8.8.8.8'],{headers:{'x-real-ip':'8.8.8.8'}},
    '','example.org','https://8.8.8.8/','8.8.8.8:8080','127.0.0.1, 8.8.8.8',' 8.8.8.8','[2001::1]',
    '256.1.0.1','1.2.3','0.0.0.0','10.0.0.1','100.64.1.2','127.1.1.1','169.254.1.2','172.31.0.1',
    '192.168.1.1','192.0.2.4','198.51.100.2','203.0.113.4','224.1.2.3','255.255.255.255',
    '::','::1','::ffff:127.0.0.1','::ffff:c0a8:1234','fe80::1%eth0','fc00::2','2001:db8::4','ff02::2'])
    assert.equal(lookup(address),'XX',String(address));
});

test('full-width IPv6 paths reach the low bit and preserve unknown markers',t=>{
  const path=folder(t);
  const rows=Array.from({length:128},(_,i)=>[i+1,i+1]);
  rows[127]=[country(38),country(244)];
  writeFileSync(join(path,'GeoIPv6.dat'),dat(12,rows));
  const lookup=createRegions(path);
  assert.equal(lookup('2606:4700:4700::1000'),'CA');
  assert.equal(lookup('2606:4700:4700::1001'),'XX');
  assert.equal(lookup('::ffff:8.8.8.8'),'XX');
  assert.ok(!lookup.ipv4&&lookup.ipv6);
});

test('missing files, invalid pointers and cycles cannot fabricate a country',t=>{
  const path=folder(t),name=join(path,'GeoIP.dat');
  const empty=createRegions(path);
  assert.equal(empty('8.8.8.8'),'XX');
  assert.ok(!empty.ipv4&&!empty.ipv6);
  writeFileSync(name,dat(1,[[0,9999]]));
  const lookup=createRegions(path);
  assert.equal(lookup('8.8.8.8'),'XX');
  assert.equal(lookup('128.0.0.1'),'XX');
  for(const data of [Buffer.alloc(0),dat(12,[[0,0]]),dat(1,[[0,0]]).subarray(1)]){
    writeFileSync(name,data);
    assert.throws(()=>createRegions(path),/Invalid GeoIP/);
  }
});
