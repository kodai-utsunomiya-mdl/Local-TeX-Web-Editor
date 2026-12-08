import test from 'node:test';
import assert from 'node:assert/strict';
import { teXPackagePresets } from '../web/src/tex-packages.js';
import { missingDocumentPrograms } from '../web/src/tex-setup-session.js';

test('tool repairs contain only missing programs and their platform packages',()=>{
  const options=teXPackagePresets({programs:[
    {name:'latexmk',available:true,packages:['latexmk']},
    {name:'synctex',available:false,packages:['synctex','synctex.windows','synctex']}]});
  assert.deepEqual(options.packages,['synctex','synctex.windows']);
  assert.deepEqual(options.japanese,['collection-langjapanese']);
  assert.deepEqual(teXPackagePresets().packages,[]);
});

test('requirements follow the compiler and tools actually reported missing',()=>{
  const meta={project:{mode:'uplatex'},texPackages:{programs:['uplatex','dvipdfmx','bibtex','biber','xelatex'].map(name=>({name,available:false}))}};
  assert.deepEqual(missingDocumentPrograms(meta,null,'a.tex'),['uplatex','dvipdfmx']);
  for(const log of ['sh: 1: biber: not found',"'biber' is not recognized as an internal or external command", "Can't spawn \"biber\": No such file or directory"]) {
    const failure={status:'failed',main:'a.tex',log};
    assert.deepEqual(missingDocumentPrograms(meta,failure,'a.tex'),['uplatex','dvipdfmx','biber']);
    assert.deepEqual(missingDocumentPrograms(meta,failure,'b.tex'),['uplatex','dvipdfmx']);
  }
  assert.deepEqual(missingDocumentPrograms({...meta,project:{mode:'project'}},{status:'failed',main:'a.tex',log:"File 'biber.sty' not found"},'a.tex'),[]);
});
