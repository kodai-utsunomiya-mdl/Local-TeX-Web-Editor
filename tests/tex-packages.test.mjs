import test from 'node:test';
import assert from 'node:assert/strict';
import { missingTeXFeatures } from '../web/src/tex-recommendations.js';
import { missingDocumentPrograms } from '../web/src/tex-setup-session.js';

test('the startup selection includes the missing core tool with its platform packages',()=>{
  const rows=missingTeXFeatures({programs:[
    {name:'latexmk',available:true,packages:['latexmk']}, {name:'synctex',available:false,packages:['synctex','synctex.windows']},
    {name:'biber',available:false,packages:['biber']}]});
  assert.deepEqual(rows.map(p=>[p.id,p.packages]),[['SyncTeX',['synctex','synctex.windows']]]);
});

test('requirements follow the compiler and tools actually reported missing',()=>{
  const meta={project:{mode:'uplatex'},texPackages:{programs:['uplatex','dvipdfmx','bibtex','biber','xelatex'].map(name=>({name,available:false}))}};
  assert.deepEqual(missingDocumentPrograms(meta,null,'a.tex'),[]);
  for(const log of ['sh: 1: biber: not found',"'biber' is not recognized as an internal or external command", "Can't spawn \"biber\": No such file or directory"]) {
    const failure={status:'failed',main:'a.tex',log};
    assert.deepEqual(missingDocumentPrograms(meta,failure,'a.tex'),['biber']);
    assert.deepEqual(missingDocumentPrograms(meta,failure,'b.tex'),[]);
  }
  assert.deepEqual(missingDocumentPrograms({...meta,project:{mode:'project'}},{status:'failed',main:'a.tex',log:"File 'biber.sty' not found"},'a.tex'),[]);
});

test('recommendations reflect core navigation and the compiler or bibliography tool in use',()=>{
  const programs=['latexmk','synctex','pdflatex','lualatex','xelatex','uplatex','platex','biber'].map(name=>({name,available:false,packages:[name]}));
  const recommended=required=>missingTeXFeatures({programs},required).filter(row=>row.recommended).map(row=>row.id);
  assert.ok(!missingTeXFeatures({programs}).some(row=>['biber','uplatex'].includes(row.id)));
  assert.deepEqual(recommended([]),['latexmk','SyncTeX','pdfLaTeX']);
  assert.deepEqual(recommended(['uplatex','biber']),['latexmk','SyncTeX','uplatex','biber']);
});
