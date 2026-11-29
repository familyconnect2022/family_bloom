'use strict';
// Canonical reading geometry mirrors the learning studio (em units).
// Display math is centered by the editor's block node, regardless of paragraph alignment.
const readingLayout=Object.freeze({lineHeight:1.65,paragraphAfter:.6,headingBefore:.6,headingAfter:.6,listMargin:.5,listIndent:1.5,formulaMargin:8,headings:Object.freeze([1.55,1.35,1.18,1.08,1,1])});
const paragraphAlignment=value=>['left','center','right','justify'].includes(value)?value:'left';
const formulaAlignment=display=>display==='block'?'center':undefined;
function paragraphRows(children){const rows=[];let row=[];for(const child of children){if(child.type==='bloomFormula'&&child.attrs?.value?.display==='block'){if(row.length)rows.push(row);rows.push([child]);row=[];}else row.push(child);}if(row.length)rows.push(row);return rows.length?rows:[[]];}
module.exports={readingLayout,paragraphAlignment,formulaAlignment,paragraphRows};
