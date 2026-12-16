'use strict';

function createImageQualityEngine(){
const lum = (pixels, at) => (77 * pixels[at] + 150 * pixels[at + 1] + 29 * pixels[at + 2]) / 256;

function analyzeImage({ data, width, height }, profile) {
 let edges = 0, highContrast = 0, alpha = false;
 for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
   const p = (y * width + x) * 4;
   alpha ||= data[p + 3] < 255;
   const v = lum(data, p);
   highContrast += Number(v < 50 || v > 215);
   if (x) edges += Number(Math.abs(v - lum(data, p - 4)) > 36);
   if (y) edges += Number(Math.abs(v - lum(data, p - width * 4)) > 36);
  }
 }
 const count = width * height;
 return { alpha, detail: edges / (2 * count), protectText: ['diagram', 'document'].includes(profile) ||
  highContrast / count > .62 && edges / (2 * count) > .018 };
}

// Local structural similarity, gradient retention and color/alpha distortion.
function imageQuality(reference, candidate, protectText) {
 const a = reference.data, b = candidate.data, { width, height } = reference;
 let similarity = 0, worst = 1, blocks = 0, gradient = 0, edgeError = 0, color = 0, alpha = 0;
 for (let by = 0; by < height; by += 8) {
  for (let bx = 0; bx < width; bx += 8) {
   let n = 0, sumA = 0, sumB = 0, aa = 0, bb = 0, ab = 0, localEdge = 0;
   for (let y = by; y < Math.min(height, by + 8); y++) {
    for (let x = bx; x < Math.min(width, bx + 8); x++) {
     const p = (y * width + x) * 4;
     const u = lum(a, p) * a[p+3] / 255, v = lum(b, p) * b[p+3] / 255;
     n++; sumA += u; sumB += v; aa += u*u; bb += v*v; ab += u*v;
     alpha = Math.max(alpha, Math.abs(a[p+3] - b[p+3]));
     if (a[p+3] && b[p+3]) for (let c = 0; c < 3; c++) color += Math.abs(a[p+c] - b[p+c]);
     if (x > 0) {
      const edgeA = u - lum(a, p-4) * a[p-1] / 255, edgeB = v - lum(b, p-4) * b[p-1] / 255;
      localEdge += Math.abs(edgeA); edgeError += Math.abs(edgeA - edgeB);
     }
     if (y > 0) {
      const q = p - width * 4;
      const edgeA = u - lum(a, q) * a[q+3] / 255, edgeB = v - lum(b, q) * b[q+3] / 255;
      localEdge += Math.abs(edgeA); edgeError += Math.abs(edgeA - edgeB);
     }
    }
   }
   gradient += localEdge;
   const u = sumA / n, v = sumB / n;
   const score = (2*u*v+6.5025)*(2*(ab/n-u*v)+58.5225) /
    ((u*u+v*v+6.5025)*(aa/n-u*u+bb/n-v*v+58.5225));
   similarity += score; blocks++;
   if (localEdge >= n * 5) worst = Math.min(worst, score);
  }
 }
 const ssim = similarity / blocks, edgeDeviation = edgeError / Math.max(gradient, width*height*4);
 const colorDeviation = color / (width*height*3);
 return { ssim, edgeDeviation, colorDeviation, alphaDeviation:alpha,
  accepted: alpha <= 4 && ssim >= (protectText ? .985 : .97) && worst >= (protectText ? .89 : .67) &&
   edgeDeviation <= (protectText ? .15 : .30) && colorDeviation <= (protectText ? 3 : 5) };
}

return {analyzeImage,imageQuality};
}
const engine=createImageQualityEngine();
module.exports={...engine,createImageQualityEngine};
