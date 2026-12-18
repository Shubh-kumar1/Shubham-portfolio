const test=require('node:test');
const assert=require('node:assert/strict');
const {editEntry,manageList,readPage,writeList}=require('../lib/editor');
const empty='<div class="project-list"><!-- end projects --></div><section><div class="skill-groups"><div><span>Languages</span><p>Java</p></div></div></section>';
const card={name:'Example',stack:['Java'],description:'Example',github:'',demo:'',images:[]};
const initial=writeList(empty,[{...card,id:'sporto',images:['assets/sporto/map.png']},{...card,id:'second',name:'Another'}]);
test('order requires a complete permutation and preserves images',()=>{
  const result=manageList(initial,'order',['second','sporto']);
  assert.deepEqual(readPage(result).entries.map(e=>e.id),['second','sporto']);
  assert.deepEqual(readPage(result).entries[1].images,['assets/sporto/map.png']);
  for(const data of [['second'],['second','second'],['second','missing']])assert.throws(()=>manageList(initial,'order',data));
});
test('deleting a project does not remove the other projects or skills',()=>{
  const result=manageList(initial,'delete','sporto');
  assert.deepEqual(readPage(result).entries.map(e=>e.id),['second']);
  assert.deepEqual(readPage(result).skills,[['Languages','Java']]);
  assert.throws(()=>manageList(result,'delete','sporto'));
  assert.equal(readPage(manageList(result,'delete','second')).entries.length,0);
});
test('editing preserves order and rejects foreign images and unsafe URLs',()=>{
  const edit={...card,id:'sporto',description:'<b>text</b>',images:[{keep:'assets/sporto/map.png'}]};
  const result=editEntry(initial,edit);
  assert.match(result.updated,/&lt;b&gt;text/);
  assert.equal(readPage(result.updated).entries[0].id,'sporto');
  assert.equal(result.uploads.length,0);
  assert.throws(()=>editEntry(initial,{...edit,images:[{keep:'assets/other.webp'}]}));
  assert.throws(()=>editEntry(initial,{...edit,demo:'javascript:alert(1)'}));
});
