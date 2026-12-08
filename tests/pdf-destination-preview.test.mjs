import test from 'node:test';
import assert from 'node:assert/strict';
import { destinationPreview } from '../web/src/pdf-destination-preview.js';

test('a citation ends at the next named destination returned by PDF.js', async () => {
  const ref = { num: 15, gen: 0 };
  const cite = [ref, { name: 'XYZ' }, 20, 700];
  const next = [{ ...ref }, { name: 'XYZ' }, 20, 641];
  const page = {
    pageNumber: 1, ref, view: [0, 0, 600, 800],
    getViewport: () => ({ height: 800, convertToViewportPoint: (x,y) => [x,800-y] }),
    getTextContent: async () => ({
      items: [[690,'A. Author. A paper title. In Proceedings, 2020.'],[630,'B. Other. A different title.']].map(([y,str]) => ({str,transform:[1,0,0,1,20,y],height:12,width:200})),
    }),
  };
  const pdf = { numPages: 1, getDestination: async () => cite, getDestinations: async () => new Map([['cite.author',cite],['cite.other',next]]), getPageIndex: async () => 0, getPage: async () => page };
  const result = await destinationPreview(pdf,'cite.author',400,()=>true,()=>{});
  assert.equal(result.citation.title,'A paper title');
  assert.equal(result.citation.author,'A. Author.');
  assert.equal(result.citation.year,'2020');
  assert.equal(result.citation.key,'author');
});
