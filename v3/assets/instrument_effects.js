/*
 * =====================================================================
 *  assets/instrument_effects.js — 組み立てモードの「加工の動き」を選んで流す
 * =====================================================================
 *  動きは1つ1ファイル（instrument_fx_*.js）。ここは、いつどれを流すかと、流すときに渡す道具（fx）だけを持つ。
 *  工程と選ぶ欄は instrument_steps.js、部品が飛んできて付く動きは instrument_making.js。
 *
 *  動きのファイルの形:
 *    export default {
 *      id: 'aged',
 *      holds: ['fret'],                    // 自分で付ける部品（工程に入る動きだけ。省ける）。play() まで画面に出ない
 *      play(fx) {                         // 始まるときに1回。流す必要がなければ null を返す
 *        return {
 *          length: 1800,                  // ミリ秒
 *          view: { spot: 'bridge', w: 0.34, h: 0.42, yaw: 0.25, pitch: 0.12 }, // 見る所（省くと今のまま）。終わると元の見る所へ戻る
 *          frame(t, k) {},                // 毎フレーム。t = 経過ミリ秒、k = 0〜1
 *          end() {},                      // 終わり、または飛ばしたとき（省ける）。fx.props と fx.over の片付けは要らない
 *        };
 *      },
 *    };
 *
 *  fx:
 *    （cover は view と一緒に使わない。before は、見る所へ寄る前の絵）
 *    before          変える前の画面の絵（canvas）。3D は、play() が呼ばれたときにはもう変えた後の姿になっている
 *    over            画面に重ねた 2D の ctx。大きさは fx.w × fx.h。毎フレーム自分で描き直す
 *    cover(erase)    over に before を敷き、erase(ctx) で塗った形の所だけ消す（= 変えた後の姿が見えてくる）。before は写す前の絵で、消さなければ変える前のまま
 *    changed()       変える前と後で色の違う所 { mask: canvas, top, bottom }（top・bottom は 0〜1）
 *    props           道具（紙やすり・缶・オーブンなど）の 3D を足す THREE.Group。座標は楽器の中の座標（1mm = MM、表が +z、ヘッドが +y）
 *    bench           胴に載せる前の板だけを出している工程か
 *    part(name)      部品の { geometry, box, center }（中の座標）。無ければ null。名前は guitar_build.js の b.part（body・neck・fret・inlay・string・pot …）
 *    spots           userData.spots（bridge・head・peg などの位置）
 *    project([x, y, z])  中の座標 → 画面の [px, py]
 *    lift(name, [x, y, z])  その部品だけを動かす（fret や inlay を浮かせて、順に下ろすとき）。1つずつ動かすなら pieces(name)
 *    pieces(name)    部品を縦に離れているものごとに分けた [{ mesh, center }]。mesh.position・rotation・scale・visible を変えてよい。終わると元へ戻る
 *    pre・from・to   'gt' か 'ba'、変える前と後の部品の番号（FaceParts の項目）
 *    home            動きの終わりに戻る見る所
 *    painted         動きが始まる前に、胴を塗ってあったか
 *    color           塗る色 rgb(…)（色を変えたときだけ）
 *    audio()         音を出してよければ AudioContext、だめなら null
 *    MM・THREE
 *  頂点や材質は使い回しなので、geometry や material を書き換えない。自分で作ったものは props に入れれば片付く。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { MM } from './guitar_rules.js';
import aged from './instrument_fx_aged.js';
import bind from './instrument_fx_bind.js';
import bolt from './instrument_fx_bolt.js';
import bridge from './instrument_fx_bridge.js';
import brush from './instrument_fx_brush.js';
import buff from './instrument_fx_buff.js';
import burst from './instrument_fx_burst.js';
import check from './instrument_fx_check.js';
import foto from './instrument_fx_foto.js';
import fret from './instrument_fx_fret.js';
import glitter from './instrument_fx_glitter.js';
import inlay from './instrument_fx_inlay.js';
import nut from './instrument_fx_nut.js';
import peg, { pegSwap } from './instrument_fx_peg.js';
import pscrews from './instrument_fx_pscrews.js';
import sand, { scrape } from './instrument_fx_sand.js';
import screws, { pinScrews, screwEffect } from './instrument_fx_screws.js';
import solder from './instrument_fx_solder.js';
import spray from './instrument_fx_spray.js';
import tune from './instrument_fx_tune.js';

const [CHECK, GLITTER] = [1, 5]; // gtAge・baAge
const PLAIN_GRAINS = [0, ...window.FaceParts.WOOD_GRAINS]; // なしと、木そのものの木目。杢ではないので、描く動きを見せない
const GLOSS = 1; // BodyFinish
const QUICK = 3; // 「なし」を選んだときの早送り

/** 工程に入って、部品が付いたあと */
/** 色を選んでから締めるネジの動き。guitar_screws.js の SCREW_PARTS ごと */
export const screwDrives = {
  neck: screwEffect('nscrews', 'nscrew', [0.16, 0.2]), peg: screwEffect('gscrews', 'gscrew', [0.2, 0.24]), pickup: pscrews,
  guard: screws, bridge: screwEffect('bscrews', 'bscrew', [0.2, 0.24]), pin: pinScrews,
};
/* まだ色を選んでいないネジは出ていないので、ネジの動きは何もしない */
const ENTER = { bind: [bind], grain: [sand], inlay: [inlay], fret: [fret], nut: [nut], peg: [peg, screwDrives.peg], join: [bolt, screwDrives.neck], wiring: [solder], cover: [screws], mount: [screws], bridge: [bridge, screwDrives.bridge], pin: [pinScrews], done: [tune] };
/** 工程を終えて次へ進む前 */
const LEAVE = { figure: [buff] };

/** 工程を1つ先へ進むときの動き。painted = 胴を塗った */
export const effectsOn = {
  enter: (id) => ENTER[id] || [],
  leave: (id, { painted, gloss }) => (LEAVE[id] || []).filter((effect) => effect !== buff || painted && gloss),
};

/** バインディングを選んだとき。選ぶまで付いていないので、工程に入ったときではなく、選んだときに流す */
export const binding = bind;
/** ピックアップのネジ。ネジの色を選んだときに落として締める */

/** ペグを付けるとき・外すとき。外すときは undo で逆に流す */
export const pegging = peg;
export { pegSwap };

/** 項目を変えたときの動き。names = 変わった項目（gt・ba を除いた名前）、to = 変えた後、painting = 塗る工程。無ければ null */
export function effectOf(names, pre, to, painting) {
  if (names.includes('Age')) {
    const age = to[`${pre}Age`];
    return !age ? { effect: spray, quick: true, plain: true } : { effect: age === CHECK ? check : age === GLITTER ? glitter : aged };
  }
  if (names.includes('Grain') && !names.includes('Color') && !painting && !to[`${pre}Grain`]) return { effect: scrape }; // 「なし」は削り落とす
  if (names.includes('Grain') && !names.includes('Color')) return painting || PLAIN_GRAINS.includes(to[`${pre}Grain`]) ? { effect: spray, plain: true } // 杢目(塗る前)はただ入れ替え、柄は貼る・描く
    : { effect: Math.random() < 0.5 ? foto : brush };
  if (names.includes('Hotei') && !names.includes('Color')) return to[`${pre}Hotei`] ? { effect: Math.random() < 0.5 ? foto : brush } : { effect: scrape }; // 布袋柄も描く・削る
  if (painting && names.includes('Color')) return { effect: burst };
  if (names.includes('BodyFinish') && to[`${pre}BodyFinish`] <= GLOSS && !names.includes('Color')) return { effect: buff };
  return painting ? { effect: spray } : null;
}

/** 音。初めの操作のあとで作り、切ってあれば null */
const SOUND_KEY = 'isim-sound';
let context = null;
let muted = false;
try { muted = localStorage.getItem(SOUND_KEY) === '0'; } catch { /* 使えない環境では、毎回鳴る設定から始まる */ }
export const sound = {
  get on() { return !muted; },
  set on(value) {
    muted = !value;
    if (muted) context?.suspend(); else context?.resume();
    try { localStorage.setItem(SOUND_KEY, muted ? '0' : '1'); } catch { /* 覚えられないだけ */ }
  },
  /** クリックの中で呼ぶ。後から鳴らせるようになる */
  wake() {
    if (muted) return;
    const Context = window.AudioContext || window.webkitAudioContext;
    if (Context) (context ??= new Context()).resume();
  },
  context: () => (muted ? null : context),
};

/** 2枚の絵で色の違う所だけが不透明な絵と、その上下の端（0〜1）。小さくして比べる */
export function changed(before, after) {
  const [w, h] = [Math.ceil(before.width / 2), Math.ceil(before.height / 2)];
  const pixels = [before, after].map((image) => {
    const ctx = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, w, h);
    return [ctx, ctx.getImageData(0, 0, w, h)];
  });
  const [[, { data: a }], [ctx, out]] = pixels;
  const b = out.data;
  let [top, bottom] = [1, 0];
  for (let i = 0; i < b.length; i += 4) {
    const far = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
    b[i + 3] = Math.max(0, Math.min(255, 6 * (far - 36))); // 艶だけの差は数えない
    if (far > 80) {
      const y = Math.floor(i / 4 / w) / h;
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  ctx.putImageData(out, 0, 0);
  return { mask: ctx.canvas, top: bottom ? top : 0, bottom: bottom || 1 };
}

/** 画面と同じ大きさの、新しい canvas */
export const sheet = ({ width, height }, more = {}) => Object.assign(document.createElement('canvas'), { width, height, ...more });
const copyOf = (canvas) => { const out = sheet(canvas); out.getContext('2d').drawImage(canvas, 0, 0); return out; };

/**
 * 動きを1つ始める。返り値 { length, frame(t), end() }。流すものが無ければ null
 * entry = { effect, quick, plain, undo（逆に流して、部品を外す） }、sim = instrument_steps.js の sim、tools = instrument_making.js が渡す { lift, pieces, part }、change = 楽器を変える（変えないなら省く）
 */
export function begin({ effect, quick = false, plain = false, undo = false }, { sim, tools, change, from, color, home, painted = false, later = [] }) {
  const { canvas } = sim;
  sim.render();
  const before = copyOf(canvas);
  const to = change ? (change(), sim.parts()) : from;
  const obj = sim.object();
  const source = obj.children[0];
  const over = sheet(canvas, { className: 'isim-stage__spray' });
  canvas.after(over);
  const props = new THREE.Group();
  props.name = 'props';
  props.position.copy(source.position);
  props.scale.copy(source.scale);
  obj.add(props);
  const pen = over.getContext('2d');
  const kit = tools(obj);
  let diff = null;
  const point = new THREE.Vector3();
  const fx = {
    MM, THREE, before, props, over: pen, w: canvas.width, h: canvas.height,
    pre: sim.kind(), from, to, painted, home, bench: Boolean(obj.children.find((o) => o.name === 'making')?.userData.bench), color: plain ? null : color, spots: source.userData.spots,
    changed: () => { if (!diff) { sim.render(); diff = changed(before, canvas); } return diff; },
    cover(erase) {
      pen.globalAlpha = 1;
      pen.globalCompositeOperation = 'copy';
      pen.drawImage(before, 0, 0);
      pen.globalCompositeOperation = 'destination-out';
      erase?.(pen);
      pen.globalCompositeOperation = 'source-over';
    },
    project(at) {
      const { x, y } = sim.project(source.localToWorld(point.set(...at)));
      return [(x + 1) / 2 * canvas.width, (1 - y) / 2 * canvas.height];
    },
    audio: () => (quick ? null : sound.context()),
    ...kit,
  };
  const clean = () => {
    over.remove();
    obj.remove(props);
    props.traverse((o) => { o.geometry?.dispose(); for (const m of [o.material].flat()) m?.dispose(); });
  };
  kit.hide(later);
  const act = effect.play(fx);
  if (!act) { clean(); return null; }
  if (undo) act.frame(act.length); // 見る所も、付け終わりの姿から始める
  const speed = quick ? QUICK : 1;
  const TURN = 420; // 見る所へ寄るまで
  const BACK = 300; // 工程の見る所へ戻るまで
  const turning = act.view && sim.look(act.view, 0);
  const lead = turning ? TURN : 0;
  const played = act.length / speed + lead; // 加工が終わる時刻。このあと、工程の見る所へ戻る
  const returns = Boolean((act.view || effect.faces) && home); // faces は呼ぶ側が正面へ回してある
  const back = returns ? BACK : 0;
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    act.end?.();
    kit.settle();
    clean();
  };
  if (change) fx.cover(); // 寄るまでは、変える前の絵のまま
  return {
    length: played + back,
    frame(ms) {
      if (back && ms >= played) {
        if (!done) { finish(); sim.look(home, 0); }
        const k = Math.min(1, (ms - played) / back);
        sim.look(home, k * k * (3 - 2 * k));
        sim.render();
        return;
      }
      if (turning) sim.look(act.view, Math.min(1, ms / TURN) ** 0.8);
      const t = Math.min(act.length, Math.max(0, ms - lead) * speed);
      const at = undo ? act.length - t : t;
      act.frame(at, at / act.length);
      sim.render();
    },
    end() {
      finish();
      if (returns) sim.look(home, 1);
      sim.render();
    },
  };
}
