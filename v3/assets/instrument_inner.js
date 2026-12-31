/*
 * =====================================================================
 *  assets/instrument_inner.js — 楽器の内側の材質（塗っていない木肌と、空洞の奥に貼った紙）
 * =====================================================================
 *  面は増やさず、胴の中の位置（m）から木目と色むらを描く。明るさは頂点の色が持つ
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { GRAIN } from './instrument_surface.js';

const PLY = `
varying vec3 vInner;
float iHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float iNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(iHash(i), iHash(i + vec2(1.0, 0.0)), f.x), mix(iHash(i + vec2(0.0, 1.0)), iHash(i + 1.0), f.x), f.y);
}
float iCloud(vec2 p) { return 0.6 * iNoise(p) + 0.4 * iNoise(p * 2.3 + 17.0); }
// 縦に通る山形の年輪、細い繊維、導管。遠くでは細かい順に平均へ寄せて、ちらつかせない
vec3 innerWood(vec3 c, vec3 p) {
  float s = p.x + p.z * 0.8, y = p.y, dot1 = fwidth(s) + 0.1 * fwidth(y);
  float bend = s + 0.02 * (iCloud(vec2(s * 9.0, y * 5.0)) - 0.5);
  float ring = length(vec2(bend - 0.015, 0.05 * (1.0 - exp(-abs(y + 0.12) * 4.0)))) * 150.0 + 1.1 * iCloud(vec2(s * 30.0, y * 7.0));
  float t = fract(ring), band = smoothstep(0.1, 0.8, t) * (1.0 - smoothstep(0.86, 1.0, t)) * (0.4 + 0.6 * iHash(vec2(floor(ring), 1.0)));
  band = mix(band, 0.28, smoothstep(0.002, 0.006, dot1));
  float hair = mix(iNoise(vec2(bend * 1300.0, y * 38.0)), 0.5, smoothstep(0.0003, 0.001, dot1));
  float streak = iNoise(vec2(bend * 330.0, y * 11.0));
  float pore = smoothstep(0.76, 0.9, iNoise(vec2(bend * 900.0 + 40.0, y * 85.0))) * (1.0 - smoothstep(0.0003, 0.0009, dot1));
  float shade = 1.17 - 0.34 * band - 0.16 * hair - 0.2 * streak - 0.3 * pore;
  c *= pow(vec3(max(shade, 0.2)), vec3(0.8, 1.2, 1.7)); // 濃い所は黒でなく茶色
  c.g *= 0.86 + 0.14 * smoothstep(0.05, 0.4, c.r); // 暗い所は、緑がからず赤茶へ沈む
  float warm = iCloud(vec2(s * 13.0 + 5.0, y * 6.0)) - 0.5; // 板の中の、赤みと黄みのむら
  return c * (1.0 + warm * vec3(0.18, 0.34, 0.62));
}
`;
// 1枚の木を掘った面。胴の表（instrument_surface.js の木目）と同じ式で描くので、木目が表から底まで続く。明るさは頂点の色
const SOLID = (kind) => `
varying vec3 vInner; varying vec3 vFace;
#define GRAIN_KIND ${kind}
#define GLITTER 0
#define STAIN_KIND 0
const vec4 woodTrait = vec4(1.0);
${GRAIN}
vec3 innerWood(vec3 c, vec3 p) { return c * pow(vec3(max(0.1, grain(plank(p, normalize(vFace))))), vec3(1.0, 1.25, 1.5)); }
`;
/** 塗っていない木肌にする。kind = 掘った木の木目（WOOD_GRAINS）。0 なら、箱の胴の裏に貼った板 */
export function innerWood(material, kind = 0) {
  material.customProgramCacheKey = () => `inner-wood-${kind}`;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vInner; varying vec3 vFace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvInner = position; vFace = normal;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${kind ? SOLID(kind) : PLY}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = innerWood(diffuseColor.rgb, vInner);');
  };
  return material;
}

/** サイトのロゴ（logo-abbey.png の輪郭）。幅600・高さ274 */
const LOGO = 'M187 272C187 272 188 270 189 268C189 266 190 263 191 262C191 261 191 260 192 259C192 258 193 257 193 256C193 255 195 251 196 248C199 239 200 237 201 234C201 232 202 230 203 228C204 226 204 223 205 222C205 221 206 218 208 215C209 211 210 208 211 206C211 205 213 200 214 197C215 193 217 188 218 186C218 184 219 181 220 181C220 180 221 178 222 175C222 173 224 169 225 166C225 164 227 160 228 158C228 155 229 153 229 152C230 152 231 149 231 147C232 144 234 140 234 138C235 136 237 132 237 129C238 127 239 124 240 123C242 117 242 117 229 117C223 117 218 117 218 117C218 116 219 112 224 98C225 95 227 89 228 87C229 84 230 79 232 75C234 68 236 62 239 54C240 51 241 48 241 47C242 47 243 44 243 42C244 39 245 37 245 36C246 35 247 33 247 31C248 28 250 23 251 20C252 16 254 11 255 8C256 5 257 3 257 2L258 -0L286 -0C314 -0 315 0 316 1C317 2 318 2 318 2C327 2 335 16 332 27C329 40 323 50 314 56C312 58 312 59 313 61C316 66 316 66 316 73C316 79 316 80 315 82C314 84 314 85 314 86C314 87 314 88 313 88C313 88 312 89 312 90C310 97 298 111 292 113C286 116 287 117 296 117C305 117 305 117 307 110C308 107 310 103 311 100C312 97 313 94 313 93C314 92 314 91 314 90C314 90 314 89 315 88C315 87 316 85 316 84C316 84 316 83 317 83C317 82 318 78 320 73C320 72 322 68 323 64C324 61 326 56 327 53C329 47 332 37 333 36C333 35 337 26 339 19C340 17 340 14 341 14C341 13 342 11 343 8C344 5 344 3 345 2C345 2 345 1 345 1C345 0 349 0 373 0C391 0 401 0 401 0C401 1 402 1 404 2C417 5 423 17 420 30C418 35 417 38 411 47C410 48 408 51 405 54C400 59 400 59 402 62C405 67 406 79 402 86C402 87 401 88 401 89C399 95 389 108 383 112C374 117 369 118 342 118C324 118 322 118 330 122C341 127 344 142 339 158C338 159 338 161 338 162C338 162 337 163 337 163C337 164 336 165 336 166C336 167 335 168 335 168C335 169 334 169 334 170C334 173 325 186 317 194C313 198 313 198 313 200C313 201 314 204 314 206C316 220 315 231 306 255C304 261 302 267 302 269L301 272L280 272L258 272L258 271C258 270 259 269 259 268C259 267 260 265 260 264C261 263 262 259 263 256C264 253 266 250 266 249C266 248 267 245 268 243C277 220 276 215 263 215C255 214 255 214 251 227C250 229 250 230 249 231C249 231 249 233 248 234C248 235 247 239 245 242C242 251 241 253 241 255C240 257 240 258 239 259C239 260 235 270 235 271L235 272L211 272C198 272 187 272 187 272ZM1 216C-0 216 -0 215 1 215C1 214 4 210 7 205C10 200 12 196 13 195C14 193 14 193 17 189C19 185 20 184 22 180C22 180 23 177 24 176C25 174 27 172 27 171C28 170 30 167 32 164C39 152 41 148 42 147C42 146 44 143 46 140C47 137 51 132 53 128C55 124 58 119 60 116C62 113 63 111 64 110C64 109 65 107 67 105C69 101 70 99 71 97C72 96 73 94 74 92C75 91 76 88 77 87C78 86 80 83 81 81C83 78 86 73 87 70C89 67 91 64 91 63C92 63 93 60 95 57C97 53 100 49 102 46C103 43 105 40 106 40C106 39 108 36 110 33C111 30 113 27 113 26C114 26 115 24 116 22C117 20 119 17 119 16C120 15 121 14 121 13C125 7 128 2 128 2C129 1 226 1 226 2C227 3 226 12 226 17C225 19 225 23 225 26C224 30 224 34 224 35C223 37 223 41 223 44C222 48 222 52 222 53C221 55 221 57 221 59C220 63 219 78 218 86C217 89 217 94 217 97C216 100 216 105 215 109C215 112 214 119 214 124C213 129 212 136 212 139C211 143 211 148 211 150C210 153 210 158 209 161C209 165 208 172 208 177C207 183 206 189 206 192C205 195 205 201 205 204C204 212 203 215 202 216C201 217 140 217 137 216C135 216 135 213 136 207C136 205 137 200 137 196C137 192 138 187 138 185C139 180 140 181 113 181C88 181 89 181 87 183C86 185 82 192 82 193C81 194 79 197 78 199C70 213 68 215 68 216C66 217 2 217 1 216ZM350 213C338 210 330 191 335 176C335 174 336 173 336 172C336 171 336 170 336 169C337 168 337 167 338 166C338 165 338 164 339 163C339 163 339 162 340 161C340 160 340 159 341 159C341 158 342 157 342 157C342 156 347 147 351 142C356 135 365 127 371 123C372 122 377 120 380 118C382 118 389 116 392 116C393 116 394 116 394 116C395 115 401 98 404 90C404 89 404 87 405 86C405 85 406 83 406 82C408 78 417 51 417 49C417 48 420 41 423 32C426 24 429 13 431 8L434 0L484 0L534 0L534 2C534 3 535 6 535 10C536 13 536 17 537 19C537 25 538 25 542 20C543 19 547 14 550 9C554 5 557 1 557 1C557 -0 596 -1 596 0C596 1 595 2 594 3C593 4 590 7 588 10C585 13 583 16 583 16C583 16 570 32 562 42C559 45 557 48 556 48C556 49 552 53 549 57L543 65L538 81C535 90 531 102 529 106C526 117 525 116 535 117C568 118 575 152 551 189C550 189 549 190 549 190C549 190 548 192 546 194C541 200 532 206 524 209C514 213 479 214 479 211C479 211 484 197 486 191C486 190 489 180 493 170C496 160 501 145 504 136C510 116 511 118 499 118C488 118 488 118 490 113C490 112 492 106 494 101C495 96 498 87 500 82C506 63 506 65 504 54C503 51 502 46 502 43C501 40 500 36 500 34C500 32 499 28 499 25C498 20 498 19 496 20C496 20 495 20 494 26C492 31 494 30 477 30C459 30 461 30 458 37C456 44 456 43 467 43C479 43 479 43 476 51C475 54 473 61 471 65C468 75 469 74 457 74C445 74 446 74 444 81C441 88 440 87 457 87C475 87 473 86 469 99C466 107 463 114 463 115L463 117L473 117C486 117 485 116 484 124C484 129 483 135 482 146C480 166 479 183 478 192C478 196 477 202 477 206C477 209 476 211 476 212C475 212 450 213 448 212L447 212L447 204L447 197L437 197L426 197L425 199C424 200 422 203 421 205C419 208 417 210 417 211L416 212L402 212C389 212 388 212 388 211C387 211 389 207 397 194C401 187 407 177 411 170C413 167 415 164 416 163C416 162 418 160 419 158C420 156 421 154 421 153C422 153 423 151 423 151C424 150 425 148 426 146C427 144 428 142 429 141C429 140 430 139 430 139C431 138 433 134 435 130C438 126 440 122 440 122C443 119 442 118 422 119C401 119 402 119 406 123C413 130 415 151 410 161C410 161 409 163 408 165C405 174 399 184 394 190C380 207 363 216 350 213ZM278 177C291 172 293 145 280 149C278 150 277 152 272 166C272 168 271 171 270 173C268 178 268 178 272 178C274 178 277 178 278 177ZM372 177C380 173 385 162 383 156C380 146 366 154 363 167C361 176 366 181 372 177ZM527 176C535 172 540 157 535 152C533 150 529 149 528 150C526 151 518 175 519 176C520 177 525 177 527 176ZM449 173C450 173 450 171 451 168C452 158 451 154 449 157C448 158 444 165 443 167C443 167 442 168 442 169C441 171 440 173 441 174C442 174 448 174 449 173ZM144 123C144 122 144 118 145 114C145 111 146 103 146 98C147 86 147 82 145 86C144 88 139 96 134 104C132 108 129 113 128 115C126 118 125 120 124 121C121 125 122 125 134 125L143 125L144 123ZM272 90C279 87 282 73 278 69C274 66 271 68 269 74C268 76 267 79 267 79C266 81 264 89 264 90C264 92 269 92 272 90ZM358 91C361 90 364 87 365 85C367 80 367 79 368 76C369 67 360 64 357 73C357 75 356 78 355 81C354 84 353 86 353 86C350 91 353 92 358 91ZM374 46C383 44 387 23 378 23C375 23 375 23 372 30C371 33 370 37 369 39C367 45 367 47 370 46C371 46 373 46 374 46ZM289 45C295 40 298 26 293 24C289 22 287 23 285 29C284 32 282 36 281 39C279 46 279 46 284 46C286 46 287 46 289 45Z';
/** 作者の名前。洋画の字幕のような手書きの書体（Patrick Hand、SIL Open Font License）の輪郭。原点は文字の下の線の左端、幅は約333 */
const FONT = 'Futura, "Century Gothic", "Avenir Next", "Trebuchet MS", Arial, sans-serif';
const [WIDE, HIGH] = [1024, 640];
/** 紙の絵。灰色の帯に朱色の丸い札、下に型番と番号の欄 */
function paper(model) {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [WIDE, HIGH];
  const c = canvas.getContext('2d');
  const [ink, red, cream] = ['#211c19', '#dc4a22', '#dcc7a0'];
  let seed = 7;
  const random = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647; };
  c.fillStyle = cream;
  c.fillRect(0, 0, WIDE, HIGH);
  c.fillStyle = '#9d9285';
  c.fillRect(66, 62, WIDE - 132, 168);
  c.strokeStyle = ink;
  c.lineWidth = 3;
  for (const d of [24, 40, 60]) { c.beginPath(); c.roundRect(d, d, WIDE - 2 * d, HIGH - 2 * d, 34 - d / 3); c.stroke(); }
  c.fillStyle = red;
  const dot = (x, y) => { c.beginPath(); c.arc(x, y, 6.5, 0, 7); c.fill(); };
  for (let x = 70; x < WIDE - 60; x += 46) { dot(x, 32 + 18 * random()); dot(x, HIGH - 50 + 18 * random()); }
  for (let y = 80; y < HIGH - 60; y += 44) { dot(32 + 18 * random(), y); dot(WIDE - 50 + 18 * random(), y); }
  // 札。帯の下へはみ出す
  c.save();
  c.translate(346, 176);
  c.rotate(-0.06);
  c.beginPath();
  c.ellipse(0, 0, 256, 116, 0, 0, 7);
  c.fill();
  c.lineWidth = 7;
  c.strokeStyle = cream;
  c.stroke();
  c.scale(0.56, 0.56);
  c.translate(-300, -137);
  c.fillStyle = ink;
  c.fill(new Path2D(LOGO), 'evenodd');
  c.restore();
  const write = (text, x, y, size, weight, gap, align = 'left') => { c.font = `${weight} ${size}px ${FONT}`; c.letterSpacing = `${gap}px`; c.textAlign = align; c.fillText(text, x, y); };
  c.fillStyle = ink;
  write('Abbeyroad', 640, 134, 40, 700, 5);
  write('.online', 640, 182, 40, 700, 5);
  c.lineWidth = 4;
  for (const [name, value, y] of [['BUILT BY:', 'Keigo Taoda', 340], ['SERIAL NO.', model, 448]]) {
    write(name, 150, y, 36, 800, 3);
    c.beginPath(); c.moveTo(410, y + 3); c.lineTo(880, y + 3); c.stroke();
    c.save(); c.globalAlpha = 0.82; c.font = '400 54px "Courier New", monospace'; c.letterSpacing = '4px'; c.fillText(value, 436, y - 10); c.restore();
  }
  write('Come Together, Play Together', WIDE / 2, 560, 35, 700, 3, 'center');
  // 紙の繊維と、焼けて茶色くなった縁
  for (let i = 0; i < 1500; i++) { c.fillStyle = `rgba(70, 40, 15, ${0.05 + 0.2 * random()})`; c.fillRect(random() * WIDE, random() * HIGH, 1 + 3 * random(), 1 + 2 * random()); }
  const burn = c.createRadialGradient(WIDE / 2, HIGH / 2, 200, WIDE / 2, HIGH / 2, 640);
  burn.addColorStop(0, 'rgba(120, 70, 20, 0.05)');
  burn.addColorStop(1, 'rgba(110, 60, 15, 0.42)');
  c.fillStyle = burn;
  c.fillRect(0, 0, WIDE, HIGH);
  return canvas;
}
/** 空洞の奥の紙。頂点の色は、赤・緑が絵の位置、青が明るさ（guitar_front.js の holeLabel） */
export function innerLabel(model) {
  const map = new THREE.CanvasTexture(paper(model));
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 });
  material.customProgramCacheKey = () => 'inner-label';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.label = { value: map };
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D label;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = texture2D(label, vColor.xy).rgb * vColor.z;');
  };
  return material;
}
