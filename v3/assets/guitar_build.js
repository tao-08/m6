/* 楽器の3D: ギターとベース1本の組み立て（createGuitar・createBass） */
import * as THREE from './toon/vendor/three.module.js';
import { G_RECTS, G_TONES, HOTEI_KIND } from './face_instrument_meta.js';
import { builder, FaceParts, darker, box, V, PI, sphere, meshOf, outline, cylinder, rod, lerp, perColor, perPart, forColor, startSlots, mixColor, sameColor } from './face_shapes.js';
import { backDetails, backLids, lesPaulBack, prsBack, trbxBack, revstarBack, explorerBack, cappedHeel, boltSpots } from './guitar_back.js';
import { BIND_LINES, BIND_FINISHES, bindGapColor, bindLineColor, bindChecks, BIND_STEP, BIND_SIDE, SIDE_LIP, SIDE_TALL } from './guitar_binding.js';
import { contourOf, carves, scoops, facets, heelOf, notched, shell, heelOutline, tongueOutline, tongueTip } from './guitar_body.js';
import { fretWrap, pickupFence } from './guitar_extras.js';
import { floydSocket } from './guitar_floyd.js';
import { bridgeKind, detailedBridge, OFFSET_FIT, strandTail } from './guitar_bridge.js';
import { holeOutlines, archDome, PAINT_LIFT, holePocket } from './guitar_front.js';
import { BRIDGE_FEET, drawInside, bareShaft, roundRect, ROUTE_DEEP } from './guitar_inside.js';
import { cutPocket, glueFoot } from './guitar_pocket.js';
import { flatMesh, edge, topFace, spans, toEdge, sprayDepth, smooth, withoutFront, punch, flatFace, underLine, faceMemo, band, bevelTrim, sideTrim, besideNeck, mirrorZ, circle, holeRim, finer, roundPlate, coverPlate, flat, smoothNormals, simplify, smoothExtrude, skirt } from './guitar_geometry.js';
import { guardBracket, guardPoints, guardArt, raisedGuard, fingerRest, guardPlies, flatPlies, bevelPlies, pliesOf, GUARD_PLIES, GLUED_PLIES, plexiGuard } from './guitar_guard.js';
import { headPainter, HEADS, BASS_HEADS, GUITAR_HEADS, headClamp, curveHead, headJoin, headBinding, nutSlope, tiltedHead, addShell, addWood, headStrings } from './guitar_head.js';
import { inlayOf, fretMarks, sideDots, SEAM_DOTS } from './guitar_inlay.js';
import { neckHoles } from './guitar_neck_holes.js';
import { jackWell, cupJack, longJack, plateJack, sideJack, faceJack, socket } from './guitar_jack.js';
import { clearKnob, realKnob, knurledKnob, shapedKnob, printedKnob, flutedKnob, rimmedKnob, FULL, LINED } from './guitar_knob.js';
import { halfway } from './guitar_wiring.js';
import { realNeck, chosenNeckColor, neckColor, neckLines, FRET_TOP, ACTIONS, NECK_SINK, boardRise, SADDLE_MIN, SADDLE_TOP, GAUGES, roundNeck, neckScoop, depthAt, boardEnd, boardPlate, fretWire } from './guitar_neck.js';
import { BURSTS, burstOf, COLORS, METALS, finishOf, isOil, oilTint, STAINS, LP_BACKS, PICKGUARDS, MISTS, mist, WOOD_HEX, MAPLE, burstMix, FIGURES, OIL, noise2, stainAt, DARK, TORTOISE, TORTOISE_PLAIN, GOLD_GUARD, METAL_GUARDS, plainGuard, guardFinish, PEARL, CLEAR_GUARD, tortoise, pearl, AURORA, aurora, marble, METAL, MARBLES, ROSE } from './guitar_paint.js';
import { earTab, poleHalf, PICKUP_BASE_NONE, BASS_PICKUP_HIGH, bassPlaces, replacedPickups, pickupPlaces, pickupSlots, pickupBase, BASS_SLOTS, pickupSpot, PICKUP_BLACK_HUM, PICKUP_HUM_SHAPES, PICKUP_RINGS, PICKUP_SIZES, pickupScrewSpots, drawBassPickup, filterTron, tronBase, drawTrbxPickup, rickPickup, coveredPickup, magnet, openCoils, pickupRing, coveredHum, earedCover, drawPickup, moat, openPlate, poleHole, lid, rangeCover, puColorOf } from './guitar_pickup.js';
import { PACIFICA, CONTOURED, SCULPTED_THICKNESS, BACK_LAYER, THICKNESS, LES_PAUL, ES_335, GOLD_TOP, LIGHT_PAINT, metalPaintOf, THICK_BOTTOM, PICKUPS_ON_GUARD, PRS, SPECIALS, BOLT_ON, ROUND_FRONT, ARCHTOP, MM, TREMOLO, SWAY_DEEP, tremoloOf, ARCH_RAMP, FLOAT_GUARD, FLOAT_GAP, FLOAT_GAP_BASE, GUARD_OVER_RING, GRETSCHES, GRAIN_MESH, PLATE_TOP, RICKS, RICK_BASSES, NECK_ANGLES, BOARD_BINDS, GLITTER, HEAD_JOIN, HEAD_BLEND, BOARD_ROUND, neckFinishOf, boardSheenOf, withSheen, BOARD_DEEP, LP_BOARD_DEEP, NECK_THICK, SHAFT_DEEP, BLOCK_HEEL, FOREARM_DEPTH, GUARD_DROP, FENDER_SHAPES, HEEL_FLARE, HEEL_DEEP, NECK_BODY, HEAD_EASE, HEAD_BACK, HEEL_SIDES, LP_HEEL, BOARD_SAG, BOARD_ROLL, BOARD_CORNER, SLOT_FLOOR, BOARD_BIND, SG_NECK_END, HEAD_BIND, NECK_KIND, NECK_KINDS, neckKindOf, BOARD_KINDS, MAHOGANY_KIND, sketchGrain, woodCuts, stringSkin, bodySheenOf } from './guitar_rules.js';
import { hardwareColors, slotScrew, domeScrew, bridgeTools, fastener, paintScrews, mountScrew } from './guitar_screws.js';
import { bodyOf, curveShape, fretAt, pastOf, BASS_SCALE, bodyShape, GUITARS, BASSES, FIVE_OF, SMOOTH, smoothOutline } from './guitar_shapes.js';
import { clawGround, lidLook } from './guitar_springs.js';
import { strapButton, pinKind, strapPin } from './guitar_strap.js';
import { toggleSwitch, miniSwitch, leverSwitch } from './guitar_switch.js';
import { rickBassPickup } from './guitar_rick_bass.js';
import { rickTail, rickSwap, stopTail } from './guitar_tail.js';
import { TAIL, tailParts, throughHoles, backFerrules, FLOOR } from './guitar_tail_parts.js';
import { mustangVibrato, mustangWrap, offsetTail, tailSlot, bigsbyFrame, bigsbyRocker, bigsbyWrap, bigsbyTwist, softened, bigsbySidePlate, SIDE_PLATE, bigsby, BIGSBY_SHAFT_Z, maestro, drawBentArm, ARM_PATH_PLATE, ARM_PATH } from './guitar_vibrato.js';
import { chosenKnob, knobAt, knobColorAt, tipOf, pegOf, pegsFor, paintsKnob, metalKnob, bassBridgesFor, bassBridgeOf, nutOf, nutsFor, platesFor, plateOf, headShapeOf, headAngleOf } from './guitar_choice.js';
import { NUT_LOCK, NUT_PAST, lockNut } from './guitar_nut.js';
import { slideSwitch, mustangSlide, SLIDE_HOLE, rollerWheel } from './instrument_hardware.js';
import { GUARD_RIM, GLUED_GUARDS, SPRINGS } from './guitar_rules.js';

/*
 * ----- ネジ -----
 * 曲線の形の screws = { 部品: [[x, y]…] }。座標は形の絵と同じ。値は、胴の表から部品の上の面までの高さ
 * guardSmall・guardLarge は、そのピックガードを選んだときだけ描く。pickup はピックガードがあれば板の上、無ければ胴の上
 * [x, y, 1] は、ピックアップのそばにあっても板だけを留めるネジ
 */
const SCREW_Z = { guard: 0.0128, guardSmall: 0.0128, guardLarge: 0.0128, plate: 0.0141, tail: 0.0066, bridge: 0.0226, bridgePlate: 0.0116, guardTier: 0.0178, control: 0.0106, controlTop: 0.0146, controlPath: 0.0126, jack: 0.0036, pickup: 0.0132, pickupLow: 0.0045, ring: 0.0166, onBody: 0.0006 };
/** ピックアップの両脇や耳にあるネジか。傾いたピックアップは、その向きで測る */
const nearPickup = (c, x, y) => (c.pickups || []).some(([l, t, w, h, turn = 0]) => {
  const [dx, dy, a] = [x - l - w / 2, y - t - h / 2, turn * PI / 180];
  return Math.abs(dx * Math.cos(a) + dy * Math.sin(a)) < w / 2 + (c.rickBass ? 6 : 14) && Math.abs(dy * Math.cos(a) - dx * Math.sin(a)) < h / 2 + 8;
});
/** 選んだ形とピックガードで見えるネジ [[x, y, 高さ, ピックアップを留めるネジか]…] */
function screwsOf(p, bass, detail) {
  const pre = bass ? 'ba' : 'gt';
  const { curves } = bodyOf(p, bass);
  const guard = p[`${pre}Guard`];
  const own = (guard === 2 && curves?.largeGuard) || (guard === 1 && curves?.smallGuard) || {};
  const c = { ...curves, ...own };
  // 別のブリッジに替えると、元の駒と弦留めは無くなるので、そのネジも外す。ストラトの揺れる駒（2）は標準
  const swapped = bass ? detail > 2 && p.real && bassBridgeOf(p, c) > 0 : ([1, 3, 4, 5, 6, 7, 8, 9, 10, 11].includes(p.gtArm) || (p.gtArm >= TAIL.TRAPEZE && !c.rickBridge) || (p.gtArm === 2 && !c.whammy && !c.tailplate && ![0, PACIFICA].includes(p.gtShape)));
  const hidden = { guardSmall: guard !== 1, guardLarge: guard !== 2, guardTier: true, tail: c.rickBridge ? !!p.gtArm : c.vibrato ? [1, 4, 11].includes(p.gtArm) : swapped && !([5, 7, 8].includes(p.gtArm) && c.tailplate), bridge: swapped, bridgePlate: swapped && !(!bass && c.bridgeLip), ring: !bass && p.gtPuRing === PICKUP_BASE_NONE }; // テレキャスターのリアの板は残るので、ネジも残す
  const gone = !curves ? [] : bass ? bassPlaces(p, c).flatMap((place) => place.rects.map((n) => c.pickups[n])) : replacedPickups(p, c);
  return Object.entries(c.screws || {}).flatMap(([part, list]) => (hidden[part] ? [] : list
    .filter(([x, y, plain]) => plain || (bass && !part.startsWith('pickup')) || !gone.some(([l, t, w, h]) => x > l - 14 && x < l + w + 14 && y > t - 6 && y < t + h + 6))
    .map(([x, y, plain]) => [x, y, SCREW_Z[part === 'pickup' && !guard ? 'pickupLow' : part], !plain && nearPickup(c, x, y)])));
}
const BURST_GAP = 0.025; // 平らな面のぼかしの、頂点の間をまっすぐつないだ色とのずれの上限。暗い色の差も拾うよう、平方根で比べる
/** フィンガーレストを下げる量（mm）。上の切れ込みに掛からず、1つの面に収まる所まで */
const SHEER_ORANGE = 14; // 木が透ける橙（gtColor）。貼り合わせたネックの濃い木が見える
const BUTT_GAP = 1.6 * MM; // ピックガードの縁と金属の板が、これより近ければ突き合わせとみなす
const REST_DOWN = { 2: 68, 6: 17, 7: 12, 10: 68, 11: 17, 12: 73, 13: 73 };
const REST_OUT = { 12: 70, 13: 70 }; // 弦の中心から外への距離（mm）。リッケンバッカーはピックアップの枠の外
/** 空洞の奥の紙に書く型番 */
const LABELS = { 10: 'AR-180', 12: 'AR-120', 23: 'AR-136' };
/** 中が空洞の形（gtShape）と、中の木の組み方。guitar_inside.js の hollowFrame */
const INSIDES = { 5: 'block', 10: 'box', 12: 'ml', 16: 'rick', 17: 'rick', 23: 'trestle', 24: 'ml' };
const jointOf = (poly) => Math.max(...[-0.015, 0, 0.015].flatMap((x) => spans(poly, 0, x).slice(-1))); // 胴がネックの付け根で一番上まで来る高さ
const centreOfRing = (ring) => ring.reduce(([sx, sy], [x, y]) => [sx + x / ring.length, sy + y / ring.length], [0, 0]);
/** ギターとベース。bass = true ならネックが長く、弦とつまみが少ない（5弦の形は5本） */
function stringed(p, bass, detail = 1) {
  const pre = bass ? 'ba' : 'gt';
  if (bass && FIVE_OF[p.baShape] !== undefined) p = { ...p, baShape: FIVE_OF[p.baShape], baFive: p.baShape }; // 5弦は、もとの4弦と同じ作り方にする
  const body = bodyOf(p, bass);
  const index = p[`${pre}Color`];
  const misty = MISTS.includes(index);
  const bursts = burstOf(pre, p[`${pre}Shape`], index);
  const color = body.curves?.tones?.[index] || (bursts ? bursts[Math.floor(bursts.length / 2)][1] : COLORS[index]);
  const plain = p.metalSlots ? perColor(METALS.slice(0, p.metalSlots)) : METALS[p[`${pre}Metal`]];
  const tailPlain = !bass && p.gtTail ? METALS[p.gtTail - 1] : plain; // 弦を留める部品の色（0 = ほかの金具と同じ）
  const over = hardwareColors(p[`${pre}Metals`] || 0);
  const metal = p.real ? perPart(plain, over) : plain; // 部品ごとに色を変えられる金具の色
  const bridgeMetal = p.real ? perPart(tailPlain, over.bridge ? { bridge: over.bridge } : {}) : tailPlain; // 駒。指定が無ければテールピースと同じ
  const tailMetal = p.real && !bass ? perPart(tailPlain, {}, 'tail') : bridgeMetal; // ベースは駒と分けない
  const skinOf = (i) => stringSkin(p, bass, i);
  const skins = p.real || p.skins; // 面を質感ごとに分け、木目・加工・ピックガードの柄を材質が描く。skins だけならデフォルメの形のまま
  const b = builder(null, 0, skins ? finishOf : null, Boolean(p.making));
  b.slots(p.metalSlots || 0);
  startSlots();
  b.faces = faceMemo(JSON.stringify([bass, detail, Object.entries(p).filter(([k]) => !/Metal$|Metals$|^gtTail$|^metalSlots$/.test(k))])); // 胴の表は金具の色が違っても同じ
  /* フレットの線。0 ノーマル,1 フレットレス（打たない）, 2 オイルスリック, 3 黒, 4 金, 5 銀 */
  const fret = [METAL, null, OIL, '#2a2a30', '#d2ab4c', '#f2f5fa'][p[`${bass ? 'ba' : 'gt'}Fret`] || 0];
  const fretLook = fret === METAL || fret === OIL ? undefined : { finish: 'metal' };
  if (!skins) { // 材質が色を付けないときは、頂点の色で塗り分ける
    const { add } = b;
    b.add = (geo, hex, o = {}) => add(geo, hex, isOil(hex) && !o.tint && !o.paint && !o.vertex ? { ...o, tint: oilTint(hex) } : o);
  }
  if (p.real) paintScrews(b, p[`${pre}ScrewColor`] || 0);
  const bodySheen = skins ? bodySheenOf(p, pre) : 1;
  if (bodySheen !== 1) { // 胴の塗装をまとめて置き換える。艶の番号が付いているのは塗ったネック
    const add = b.add;
    b.add = (g, hex, o = {}) => add(g, hex, o.finish?.startsWith('body') && o.finish.split('-').length < 8 ? { ...o, finish: withSheen(o.finish, bodySheen) } : o);
  }
  // 胴の厚み。thick = 面取り（片側）、depth = 平らな側面。面取りの角度と深さは厚みに合わせて小さくする
  // 削りのある形はリアルでは実物の厚み（45mm）にし、縁を大きく丸める。裏に盛る分（BACK_LAYER）は引いておく
  const sculpted = p.real && !body.curves?.slab && CONTOURED[pre].includes(p[`${pre}Shape`]);
  const crisp = p.real ? body.edge : null; // 縁をほとんど丸めない形
  const { color: bindPick, type: bindType } = FaceParts.bindOf(p[`${pre}Bind`]);
  const chosenBind = p[`${pre}BindBody`] ? bindPick : 0;
  const sideBind = bindType === BIND_SIDE ? chosenBind : 0; // 側面だけのフチ。表と裏には何も描かない
  const bind = body.roundTop || sideBind ? 0 : chosenBind; // 胴のフチ
  const lowBind = body.roundTop && !sideBind ? chosenBind : 0; // 表の縁が丸い形は、フチが裏だけに付く
  const bindLines = p.real && detail > 1 ? BIND_LINES[bindType] || body.plies || null : null; // フチの内側の線や柄（リアル）
  const trimmed = bind || (body.roundTop ? 0 : sideBind); // フチに合わせて、胴の縁を丸めず平らにする
  const plump = p.real && detail > 2 && !trimmed ? body.softEdge : null; // 表裏の縁を大きく丸める形
  const thick = sculpted ? 0.009 : plump?.[1] || crisp?.[1] || body.chamfer?.[1] || (body.thickness > 0.07 ? 0.008 : 0.0065);
  const depth = sculpted ? SCULPTED_THICKNESS - BACK_LAYER - thick * 2 : body.depth || (body.thickness || THICKNESS) - thick * 2;
  const base = body.neck || 0.11;
  const real = p.real ? realNeck(pre, p[`${pre}Shape`], body) : null;
  const unit = real ? body.curves.scale / 1000 : 0; // 絵の単位 1 の長さ
  const span = real ? real.string * unit : 0; // 弦の長さ（実物の割合）
  const length = real ? body.bridge + span - base : body.length || (bass ? 0.5 : 0.36); // 付け根から糸巻きの手前まで
  const top = base + length;
  const rim = depth / 2 + thick; // 胴の表（面取りを含む）
  const front = rim + (body.arch ? 0.005 : 0);          // 部品をのせる面
  const poly = edge(body);
  const shaped = sculpted;
  const contour = shaped ? contourOf(poly) : null;
  const carve = contour ? carves(poly, contour, bass ? 0.055 : 0.028) : null;
  // バインディングの色。2 のクリームは、もとからフチのある形ならその色。ボディとヘッドで共通
  const bindColor = bindPick === 2 && body.binding ? body.binding[0] : FaceParts.BIND_COLORS[bindPick];
  const bindFinish = skins && BIND_FINISHES[bindPick];
  const bindTone = (line) => (line ? [bindLineColor(bindPick), { finish: 'body' }] : [bindColor, { finish: bindFinish || 'body' }]);
  const bindGap = bindGapColor(bindPick);
  const scoop = p.farBody ? null : p.real && body.curves?.scoops && !trimmed ? scoops(poly, body.curves.scoops, body.curves.scale / 1000, body.curves.scoopSize || { width: 0.021, depth: 0.011, root: 0.037 })
    : plump && body.curves.facets ? facets(poly, body.curves.facets, body.curves.scale / 1000, body.curves.facetSize || { depth: 0.0145, wide: 0.034 }) : null;
  const drop = scoop ? scoop.drop : contour && !trimmed ? (x, y) => FOREARM_DEPTH * carve.forearm(x, y) : null; // 肘の削りで表が下がる深さ（フチのある胴は平らなまま）
  // レスポール（リアル）: サンバーストとゴールドトップは、裏・側面・ネックがマホガニー
  const lp = p.real && !bass && p.gtShape === LES_PAUL;
  const chosenNeck = chosenNeckColor(p, pre);
  // 木目。リアルは材質が描くので、種類と濃さの番号を質感の名前に付ける。デフォルメは胴の表の頂点の色で描く
  const grain = p[`${pre}GrainBody`] ? p[`${pre}Grain`] : 0; // 胴とネック
  const headGrain = p[`${pre}GrainHead`] ? p[`${pre}Grain`] : 0; // ヘッドの表
  const grainDepth = p[`${pre}GrainDepth`] ?? 1;
  const hotei = p[`${pre}Hotei`]; // 布袋柄。胴の表だけ、木目に重ねる
  const age = p[`${pre}Age`]; // 使い込んだ加工。胴の塗装だけに付ける（リアル）
  const stained = STAINS[index];
  // メタリック塗装。木の色のままの裏には付けない
  const metallic = metalPaintOf(p, pre);
  /** 胴の色の番号 at で塗ったネックとヘッドの、メタリックの種類。「薄」だけ、胴と同じ色なら胴とそろえる */
  const metalAt = (at) => (at === index && metallic === LIGHT_PAINT && !stained ? metallic : 0);
  const neckMetal = metalAt(p[`${pre}Wood`] === NECK_BODY || (lp && !chosenNeck && !LP_BACKS[index]) ? index : FaceParts.neckPaintOf(p[`${pre}Wood`]));
  const sidePaint = lp && chosenNeck ? neckMetal : stained || (lp && LP_BACKS[index]) ? 0 : metallic; // 胴の裏と側面。レスポールはネックと同じ色
  const neckPaint = neckMetal || (sidePaint === LIGHT_PAINT ? 0 : sidePaint);
  const faceSkin = skins && (grain || hotei || age || stained || metallic) ? `body:${grain + (hotei ? HOTEI_KIND : 0)}-${grainDepth}-${age}${stained || metallic ? `-${stained ? 1 : 0}` : ''}${metallic ? `-${metallic}` : ''}` : 'body'; // 胴の表
  const woodKind = FaceParts.WOOD_GRAINS.includes(grain) ? grain : 0;
  const solid = !bass && INSIDES[p.gtShape] ? 0 : p.bareGrain ?? (woodKind || FaceParts.WOOD_GRAINS[0]); // 掘った面の木目。箱の胴は、内側に別の板が見える
  const bareWood = (finish) => finish === 'body' && (stained || (lp && index === GOLD_TOP && !chosenNeck)); // 塗っていない裏は木目を見せる
  const woodSkin = (finish, worn = 0, kind = woodKind || (bareWood(finish) ? FaceParts.WOOD_GRAINS[0] : 0), depth = grainDepth, paint = sidePaint) => { // 胴の裏と側面・ネック
    const metal = finish === 'body' ? paint : 0;
    return skins && (kind || worn || metal) ? `${finish}:${kind}-${depth}-${worn}${metal ? `-0-${metal}` : ''}` : finish;
  };
  const rawBody = Boolean(p.making) && [18, 19, 25, 26, 27, 28, 46, 47, 48, 49].includes(index); // 楽器工房で、胴の木を選んだまま塗っていない。裏もその木
  const backWood = lp && !rawBody && (chosenNeck || LP_BACKS[index]);
  const edgeColor = stained || backWood ? stained || backWood : !p.real && !bass && p.gtShape === LES_PAUL && chosenNeck ? chosenNeck : bursts ? bursts[0][1] : body.curves?.sideShade ? darker(color, 0.22) : color;
  const flare = plump?.[0] || crisp?.[0] || body.chamfer?.[0] || (sculpted ? 0.0065 : thick) * (body.curves ? 0.6 : 1); // 面取りが外へ広がる幅。丸みを深くしても幅は広げない
  // レスポールと ES-335 はフチが、PRS はえぐれの斜めの面が目立つので、大きく映すときは曲線を細かく割る（少ないと角ばって見える）
  // バインディングは明るい色で輪郭の折れが目立つので、付けたときも細かく割る
  const coarse = detail > 2 && !bass && ([...THICK_BOTTOM, PRS].includes(p.gtShape) || (bind && body.innerLine)) ? (bind && body.innerLine ? 14 : 24) : detail > 2 && (chosenBind || body.curves?.heelTip) ? 16 : detail > 1 ? (p.real ? 10 : 14) : 5;
  // 大きく映すリアルの胴は、曲がりに合わせて割る。裏の輪郭が別にある胴は、表と点の数をそろえるので今までどおり
  // farBody = 胴が写らない見本（ナット・ペグ）。胴は輪郭も面も粗くして速くする
  const curve = p.farBody ? 5 : detail > 2 && p.real && body.curves && !body.curves.bodyBack ? SMOOTH : coarse;
  b.far = Boolean(p.farBody);
  // 胴の横の差し込み口。jackSide = 穴をあけて丸いカップ、jackPlate = 表に付ける四角い板
  const onSide = (spot) => (detail > 2 && spot ? sideJack(poly, [spot[0] * body.curves.scale / 1000, -spot[1] * body.curves.scale / 1000], flare) : null);
  const side = onSide(body.curves?.jackSide);
  const plated = onSide(body.curves?.jackPlate);
  const bindOuter = bindLines ? Math.max(0.0005, bindLines.outer - flare) : 0; // 線のあるフチの、外側の帯が内側へ入る幅。広い面取りは外側の帯が覆う
  const lineWidth = (lines) => lines.reduce((sum, [w]) => sum + w, 0);
  const bindWidth = !bind ? 0 : bindLines ? bindOuter + lineWidth(bindLines.front) : Math.max(0.0025, (body.binding ? (1 - body.binding[1]) * 0.14 : 0.0055) - flare); // 表のフチが内側へ入る幅
  const stops = bursts && bursts.map(([, hex]) => new THREE.Color(hex));
  const [bodyLow, bodyHigh] = [Math.min(...poly.map((v) => v[1])), Math.max(...poly.map((v) => v[1]))];
  /** サンバーストの色。縁から中央へ */
  const burstAt = (x, y, around = poly, deeper = 0) => { // deeper = 縁の色を広げる幅
    let d = toEdge(around, x, y) - bindWidth;
    // 実物の吹き付けは、角では両側から届いて縁の色で埋まり、くびれでは中央の色が縁の近くまで出る
    d = Math.max(0, d + Math.max(-0.06, Math.min(0.012, sprayDepth(around, x, y) - toEdge(around, x, y) + 0.006)));
    if (real && !bass && [LES_PAUL, ES_335].includes(p.gtShape)) d = Math.max(0, d - 0.024 * smooth(Math.max(0, Math.min(1, ((y - bodyLow) / (bodyHigh - bodyLow) - 0.6) / 0.2)))); // ギブソンのこの2つは、ネックの脇まで縁の色が広い
    d = Math.max(0, d - deeper);
    if (misty) return new THREE.Color().lerpColors(stops[0], stops.at(-1), mist(x, y, d));
    return burstMix(new THREE.Color(), bursts, stops, d / 0.1); // BURSTS の 1 = 縁から 10cm 弱
  };
  let backEdge = null; // 削った裏の面の外周（リアル）
  let faceEdge = poly; // 表の面の外周。ヒールの舌がある胴は、その輪郭に合わせる（元の輪郭のままだと、ネックの脇に薄いとげが立つ）
  let heelHalf = null; // ボルトオンのヒールの半分の幅
  let heel = null; // ヒールの舌の形（リアルのボルトオン）
  if (p.real && BOLT_ON[pre].includes(p[`${pre}Shape`])) {
    const [nut, most] = real ? real.neck.map((v) => v * unit) : Array(2).fill(body.strings === 5 ? 0.064 : 0.052);
    const foot = real ? top - span * (fretAt(real.frets) + pastOf(real)) : base;
    const { end } = heelOf(poly, pre, most / 2, body.curves);
    heelHalf = (nut + (most - nut) * Math.min(1, (top - end) / (top - foot))) / 2 - 0.0001; // ネックはヘッドへ向かって細くなるので、胴の端の高さに合わせる
  }
  let tongue = null; // スルーネックのベースの、胴の裏の面がネックの幅で上へ伸びる舌（リアル）。half(y) = 半分の幅、ほかは RICK_BASS の写真で測った形
  if (p.real && real && body.curves.tongue) {
    const [nut, most] = real.neck.map((v) => v * unit / 2);
    const foot = top - span * (fretAt(real.frets) + pastOf(real));
    tongue = { ...body.curves.tongue, joint: jointOf(poly), half: (y) => nut + (most - nut) * (top - y) / (top - foot) };
  }
  const fHoles = p[`${pre}FHole`] && body.curves?.fHoles;
  const mouth = !bass && p.real && body.curves?.hole; // アコースティックの丸い穴
  const holes = fHoles ? holeOutlines(fHoles, body.curves.scale, real?.holes || 1, detail)
    : mouth ? [Array.from({ length: detail > 1 ? 48 : 20 }, (_, i) => { const [k, a] = [body.curves.scale / 1000, i / (detail > 1 ? 48 : 20) * PI * 2]; return [(mouth[0] + mouth[2] * Math.cos(a)) * k, (-mouth[1] + mouth[2] * Math.sin(a)) * k]; })] : [];
  const painted = Boolean(fHoles?.painted); // 穴はあけず、縁の線だけを描いた形
  const open = p.real && holes.length > 0 && !painted; // リアルは実際に穴をあける
  const well = detail > 2 && body.curves?.jackWell ? jackWell(body.curves) : null;
  const rounded = !trimmed && Boolean(plump || (sculpted && ROUND_FRONT[pre].includes(p[`${pre}Shape`]))); // 表の縁も裏と同じくらい丸める。フチを付けると、面取りだけに戻す
  // 裏の腹の削り（TRBX）
  const hollow = plump && body.curves.backFacets ? facets(poly, body.curves.backFacets, body.curves.scale / 1000, { depth: 0.011, wide: 0.034 }) : null;
  let backTint = null; // サンバーストの裏の色（リアル）
  // 裏の輪郭が表と違う形（PRS）は、胴の側面を斜めにつなぐ。フチを付けるときは、フチの下から傾ける
  // 側面だけのフチの、上と下の端の高さ
  const lip = sideBind && p.real && !rounded ? Math.min(thick, SIDE_LIP) : thick;
  const sideHigh = rim - lip;
  const sideLow = sideHigh - Math.min(SIDE_TALL, depth * 0.4);
  const slant = body.curves?.bodyBack && { backPoints: curveShape(body.curves.bodyBack, body.curves.scale).getPoints(curve), slantFrom: sideBind ? Math.min(sideLow, depth / 2) : bind ? depth / 2 : rim };
  const backPick = !bass && p.gtShape === PRS && p.gtBack ? p.gtBack - 1 : -1; // PRS の裏だけ別の色（表と同じなら 0）
  const backHex = backPick >= 0 ? BURSTS[backPick]?.[0][1] ?? STAINS[backPick] ?? FaceParts.INSTRUMENT_COLORS[backPick] : misty ? bursts[0][1] : null;
  const ownBack = backHex ? () => new THREE.Color(backHex) : null;
  // フチは胴の一番外側から始め、表の面は inner だけ内側まで。ピックガードなどの部品より下に置く
  const inner = bindWidth;
  const drawn = skins ? 0 : sketchGrain(grain) || (hotei ? 12 : 0); // 頂点の色で描く木目。布袋柄だけのときは 12（細かい網目を使う）
  /** 胴の表の色。縁から中央へなめらかに変え、杢目は横じま、ナチュラルは縦に流れる木目を描く */
  const tone = new THREE.Color();
  const woodTint = new THREE.Color('#7c5636');
  // 白やクリームのような明るい胴は、しまを弱くする
  const paint = new THREE.Color(color).convertLinearToSRGB();
  const isPale = ({ r, g, b: blue }) => 0.299 * r + 0.587 * g + 0.114 * blue > 0.75;
  const deep = FaceParts.GRAIN_DEPTHS[grainDepth];
  const rows = detail > 1 ? 96 : 40; // 1m あたりのしまの数。引いた部屋は網目が粗いので、太く少なく
  /** 頂点の色に木目を描く。kind = 木目の種類、pale = 明るい塗装か */
  const drawGrain = (tone, x, y, kind, pale) => {
    if (kind === 1) {
      // 中央の継ぎ目で鏡写しの、少し波打つ細い横じま。長さと濃さは1本ずつ変える。色相は変えず、明るさだけ
      const side = Math.abs(x);
      const flow = y - side * 0.2 + 0.0025 * Math.sin(side * 55 + y * 23);
      const phase = flow * rows + (noise2(side * 24, flow * rows * 0.45) - 0.5) * 1.4;
      const wave = Math.sin(phase * PI * 2);
      const depth = deep * (pale ? 0.25 : 1) * (0.12 + 0.88 * smooth((noise2(side * 38 + 3, Math.floor(phase) * 7.31) - 0.2) * 2));
      tone.multiplyScalar(1 + depth * Math.sign(wave) * Math.abs(wave) ** 0.7 * (wave > 0 ? 0.6 : 0.8));
    }
    if (kind === 12) return tone; // 布袋柄の線は、下の surfaceColor で重ねる
    if (kind > 5) tone.multiplyScalar(1.12 - 0.62 * Math.min(1.3, deep * FIGURES[kind](x, y)));
    else if (kind > 1) tone.lerp(woodTint, Math.min(0.9, (pale ? 0.3 : 0.5) * deep * FIGURES[kind](x, y)));
    return tone;
  };
  const pale = isPale(paint);
  const surfaceColor = (x, y) => {
    if (bursts) tone.copy(burstAt(x, y));
    else if (stained) {
      const inside = smooth((toEdge(poly, x, y) - bindWidth) / 0.04);
      if (skins) tone.setScalar(inside); // 材質には縁からの近さだけを渡す
      else tone.copy(stainAt(x, y)).multiplyScalar(0.45 + 0.55 * inside);
    } else tone.set(color);
    drawGrain(tone, x, y, drawn, pale);
    // 布袋柄。濃さは線の濃さ
    if (hotei && !skins && G_RECTS.some(([l, low, r, high]) => x >= l && x <= r && y >= low && y <= high)) tone.lerp(new THREE.Color(G_TONES[pale ? 0 : 1]), Math.min(1, deep));
    return tone.clone();
  };
  /** 平らな面のぼかしの網目（topFace の coarse）。色がまっすぐ変わる辺は粗いままにして、面を減らす */
  const byColor = (hue) => [0.06, null, ([ax, ay], [bx, by]) => {
    const [from, to] = [hue(ax, ay), hue(bx, by)];
    return [0.25, 0.5, 0.75].some((t) => { const m = hue(lerp(ax, bx, t), lerp(ay, by, t)); return Math.max(...['r', 'g', 'b'].map((k) => Math.abs(Math.sqrt(m[k]) - Math.sqrt(lerp(from[k], to[k], t))))) > BURST_GAP; });
  }];
  if (p.real) {
    const tint = bursts && !backWood;
    const points = bodyShape(body).getPoints(curve);
    if (THREE.ShapeUtils.isClockWise(points)) { points.reverse(); slant?.backPoints.reverse(); }
    if (heelHalf) { // ヒールは胴とひと続きの形にする
      const size = heelOf(poly, pre, heelHalf, body.curves);
      const lines = heelOutline(points, size, flare);
      if (lines) heel = { ...lines, ...size };
    }
    const belly = !shaped ? null : heel ? (x, y) => carve.belly(x, y) * heel.flat(x, y) : carve.belly;
    const long = tongue && tongueOutline(points, tongue, -flare - 0.0001);
    const around = heel ? heel.outline.map((v) => [v.x, v.y]) : poly;
    if (tint) backTint = (x, y) => {
      if (!long) return burstAt(x, y, around);
      // 舌は縁の色で埋まり、根元のまわりも縁の色が広い（4001 の裏の写真）
      const near = Math.hypot(Math.max(0, Math.abs(x) - tongue.half(y)), Math.max(0, tongue.joint - y));
      return underLine(poly, x, y) ? burstAt(x, y, poly, 0.022 * smooth(1 - near / 0.05)) : stops[0].clone();
    };
    if (ownBack) backTint = ownBack;
    const flatTint = Boolean(tint && !belly && !hollow && !slant); // 削らない平らな裏にも、縁からのぼかしを描く
    const gap = detail > 2 && body.curves?.jackNotch ? notched(heel?.outline || points, body.curves.jackNotch, body.curves.scale / 1000) : null;
    backEdge = shell(b, gap?.outline || heel?.outline || long || points, { finish: woodSkin('body', age), flare, thick, depth, rim, drop, segments: detail, color: edgeColor, belly, backColor: backTint, heel, open, cut: well ? [well.hole] : [], side, front: rounded ? { hue: surfaceColor, finish: faceSkin } : null, flatten: scoop && body.curves.scoopSize?.depth, raise: hollow?.drop, crispBack: body.roundTop && rounded, bareBack: flatTint, lip, gentle: rounded && body.gentleEdge, notch: gap && { points: gap.points, z: gap && rim * body.curves.jackNotch.step }, ...slant });
    faceEdge = rounded ? backEdge.front : heel ? around : bind ? poly : drop ? points.map((v) => [v.x, v.y]) : poly; // 表を削る胴は、縁の丸みと同じ点で始めないと、縁に沿って細い隙間があく
    if (flatTint) topFace(b, backEdge.back, detail > 2 ? 0.009 : 0.018, () => -rim, backTint, woodSkin('body', age), byColor(backTint));
  } else if (slant) {
    shell(b, bodyShape(body).getPoints(curve), { finish: woodSkin('body', age), flare, thick, depth, rim, segments: detail, color: edgeColor, backColor: ownBack, lip, ...slant });
  } else {
    let solid = new THREE.ExtrudeGeometry(bodyShape(body), { depth, bevelEnabled: true, bevelSize: flare, bevelThickness: thick, bevelSegments: detail, curveSegments: curve }).translate(0, 0, -depth / 2);
    if (well) solid = withoutFront(solid, rim);
    if (side) solid = punch(solid, side);
    b.add(solid, edgeColor, { finish: woodSkin('body', age) });
    if (well) b.add(flatFace(bodyShape(body).getPoints(curve), [well.hole], rim), edgeColor, { finish: woodSkin('body', age) }); // 表は穴をあけて張り直す
  }
  if (hollow) {
    const plain = new THREE.Color(edgeColor);
    topFace(b, backEdge, hollow.bends ? 0.0018 : 0.0065, (x, y) => hollow.drop(x, y) - rim, (x, y) => (backTint ? backTint(x, y) : plain.clone()), woodSkin('body', age), [backTint ? 0.014 : 0.03, (x, y) => Math.abs(hollow.crease(x, y) - 0.001) < 0.006, hollow.bends]);
  }
  const plainHeight = body.arch ? (x, y) => rim + (p.real ? 0.0002 : 0.001) + 0.004 * smooth((toEdge(poly, x, y) - inner) / 0.07) : () => rim + (rounded ? 0 : p.real ? 0.0002 : 0.001);
  // アーチトップ。中心線が頂点の、左右へなめらかに下がるドーム。胴に載る部品は後で持ち上げる
  // archAt = その場所の面が、もとの浅い丸み（plainHeight）から高くなる分。arched = 中央の高さ
  const archTop = detail > 2 && !bass ? (ARCHTOP[p.gtShape] || 0) * MM : 0;
  const arched = archTop ? archTop - 0.004 : 0;
  const dome = archTop ? archDome(poly, archTop, inner, ARCH_RAMP[p.gtShape], p.gtShape === PRS) : null;
  const archAt = (x, y) => (dome && underLine(poly, x, y) ? dome(x, y) - (plainHeight(x, y) - rim - 0.001) : 0);
  const floating = detail > 2 && !bass && FLOAT_GUARD.includes(p.gtShape) && p.gtGuard > 0;
  const guardLift = floating ? arched + (FLOAT_GAP[p.gtShape] ?? FLOAT_GAP_BASE) : arched;
  const height = drop ? (x, y) => plainHeight(x, y) - drop(x, y) : arched ? (x, y) => plainHeight(x, y) + archAt(x, y) : plainHeight;
  // 網目の [横, 縦]。木目の細かい向きだけ細かくする
  const fineness = dome && p.gtShape !== PRS ? (bursts || stained || drawn ? 0.0085 : 0.0125) : open && !drop ? (bursts ? 0.0095 : 0.012) : p.real && detail > 2 && !bass && p.gtShape === PRS ? 0.0122 // 斜めの面とふたで増える分だけ、表を粗くする
    : detail > 1 // 穴をあけると、穴のまわりの細長い面が多く割れるので粗くする
    ? GRAIN_MESH[1][drawn] : GRAIN_MESH[0][drawn];
  const sharp = scoop && body.curves.facets && !drawn; // 折れ目の近くだけ網目を細かくする
  const ownTop = bursts || stained || grain || hotei || body.arch || body.curves?.sideShade || drop || open; // 表を別の網目で張る
  if (ownTop) topFace(b, faceEdge, sharp ? (scoop.bends ? 0.0018 : 0.0045) : scoop && body.curves.scoopSize && !bursts && !stained && !drawn ? 0.004 : misty && detail > 1 ? 0.0045 : fineness, height, surfaceColor, faceSkin, p.real && bursts && !misty && !drawn && !drop && !arched && !open && !body.arch && !body.curves?.sideShade ? byColor(surfaceColor) : sharp ? [bursts || stained ? 0.0095 : 0.028, (x, y) => Math.abs(scoop.crease(x, y) - 0.001) < 0.006, scoop.bends] : drop && !bursts && !stained && !drawn && !body.curves?.sideShade ? [0.02, scoop ? (x, y) => { const d = scoop.crease(x, y); return d > -0.004 && d < 0.006; } : (x, y) => Math.abs(carve.crease(x, y) - 0.007) < (body.gentleEdge ? 0.009 : 0.012)] : open && !dome && !body.arch && !bursts && !stained && !drawn && !body.curves?.sideShade ? [0.03, () => false] : null, [...(open ? holes : []), ...(well ? [well.hole] : [])], dome ? 0.006 : 0);
  if (ownTop && (!bind || p.making)) skirt(b, faceEdge, rim - 0.0001, height, surfaceColor, faceSkin); // フチがある胴はフチがふさぐ
  b.part('bind');
  if (bind) {
    const points = heel?.outline || bodyShape(body).getPoints(curve);
    // ボルトオンはネックの差し込み口でフチを切る。続けると、ネックの横に白い端が突き出る
    const put = (geo, ...rest) => b.add(heel ? besideNeck(geo, points, heelHalf, heel.side) : geo, ...rest);
    const ring = points.map((v) => [v.x, v.y]);
    const [lift, tall] = crisp ? [0.0014, body.plies && p.real ? rim * 2 * body.plies.side - thick - 0.0014 : 0.004] : [0.0025, 0.0015]; // 縁を丸めない形は、フチを面とほぼ同じ高さにして、側面にも見せる
    const trimSteps = body.innerLine && detail > 2 ? 2 : detail; // 点の多い輪郭なので、縁の丸みの段で面を減らす
    const [back, square] = body.innerLine && crisp ? [lift, lift] : [0.0009, 0.0008]; // 黒い線の入る形は、表裏とも角までまっすぐな、同じ形のフチにする
    /** 表か裏の面のフチ。広い帯から順に、少しずつ高く重ねる。角の先でも外側の帯が内側を覆うので、線がつぶれない */
    const strips = (lines, z, turn = (g) => g) => {
      const total = bindOuter + lineWidth(lines);
      lines.reduceRight((wide, [w, line], i) => {
        put(turn(band(ring, wide, z - BIND_STEP * (i + 1), true)), ...(bindGap && !line ? [bindGap, { finish: 'body' }] : bindTone(line)));
        return wide - w;
      }, total);
      put(turn(band(ring, bindOuter, z, true)), ...bindTone(0));
      const { checks } = bindLines;
      if (!checks || !lines.length) return;
      const at = lines.findIndex(([, line]) => !line); // 柄は地の色の帯に載せる
      const from = bindOuter + lineWidth(lines.slice(0, at));
      put(turn(bindChecks(ring, from, from + lines[at][0], z - BIND_STEP * 0.5, checks)), ...bindTone(1));
    };
    if (bindLines) strips(bindLines.front, rim + lift);
    else put(band(ring, inner, rim + lift), ...bindTone(0));
    put(bevelTrim(points, flare, thick, trimSteps, rim, lift, tall, square), ...bindTone(0));
    if (body.plies && p.real) { // カッタウェイの付け根の端。側面を縦に横切って、表と裏のフチをつなぐ帯（写真は高い弦の側だけ）
      const [x, y] = points.reduce((far, v) => (v.y > far[1] - 1e-5 && v.x > 0 ? [v.x, v.y] : far), [0, -1]);
      if (x) {
        // 表と裏のフチの断面をそのままつないで、角に段を出さない。前の面は外側の白い帯の分だけで、内側の黒い線は隠さない
        const [out, wide, over] = [flare + 0.0008, rim * 2 * body.plies.end, 0.00005];
        const half = [[-bindOuter * 0.9, rim + lift], [-0.0004, rim + lift + 0.0001], [flare * Math.SQRT1_2 + 0.0008, rim - thick + thick * Math.SQRT1_2 + square], [out, rim - thick + square]].map(([dx, z]) => [dx + (dx > 0 ? over : 0), z + over]);
        const cut = new THREE.Shape([...half, ...half.map(([dx, z]) => [dx, -z]).reverse()].map(([dx, z]) => new THREE.Vector2(x + dx, -z)));
        put(new THREE.ExtrudeGeometry(cut, { depth: wide, bevelEnabled: false }).rotateX(-PI / 2).rotateX(PI).translate(0, y + out + over, 0), ...bindTone(0));
        put(box(0.007, 0.001, (rim + lift - 0.0001) * 2, V(x + out - 0.0036, y + out - 0.0004, 0)), ...bindTone(0)); // 上の端の面。ネックとの間に見える
      }
    }
    if (body.innerLine && crisp && !bindLines) { // 表のフチの内側の細い黒い線。胴の丸みに沿わせる
      const line = band(ring, inner + 0.0014, rim);
      const at = line.attributes.position;
      for (let i = 0; i < at.count; i++) at.setZ(i, Math.max(rim + 0.001, height(at.getX(i), at.getY(i))) + 0.0003);
      put(line, '#1b1b20', { finish: 'body' });
    }
    if ((body.backBinding || (lp && bindLines?.back)) && crisp) { // レスポールは、線の入ったフチ（カスタム）だけ裏にも付く
      if (body.innerLine && !bindLines) put(mirrorZ(band(ring, inner + 0.0014, rim + 0.0005)), '#1b1b20', { finish: 'body' }); // フチの内側の細い黒い線
      if (bindLines) strips(bindLines.back || [], rim + back, mirrorZ);
      else put(mirrorZ(band(ring, inner, rim + back)), ...bindTone(0));
      put(mirrorZ(bevelTrim(points, flare, thick, trimSteps, rim, back, tall, square)), ...bindTone(0));
    } else if (body.backBinding) { // 裏のフチは表を前後に裏返して作る
      put(mirrorZ(band(points.map((v) => [v.x, v.y]), inner, rim + 0.0025)), ...bindTone(0));
      put(mirrorZ(bevelTrim(points, flare, thick, detail, rim)), ...bindTone(0));
    }
  }
  if (sideBind) {
    const points = heel?.outline || bodyShape(body).getPoints(curve);
    const strip = sideTrim(points, flare, lip < thick ? rim + 0.00012 : sideHigh, sideLow, // 角が小さい胴は、帯を表の縁にくっつける
       p.real ? 0.0004 : 0.0008);
    b.add(heel ? besideNeck(strip, points, heelHalf, heel.side) : strip, ...bindTone(0));
  }
  if (lowBind) { // 裏だけのフチ。側面にも見せる
    const points = bodyShape(body).getPoints(curve);
    if (points[0].distanceTo(points[points.length - 1]) < 1e-6) points.pop(); // 始点と終点が重なると、そこで縁が折れる
    b.add(mirrorZ(band(points.map((v) => [v.x, v.y]), 0.0022, rim + 0.0006)), ...bindTone(0));
    b.add(mirrorZ(bevelTrim(points, flare, 0.0015, detail, rim, 0.0006, 0.0055, 0.0005)), ...bindTone(0));
  }
  b.part('body');
  const shrink = (body.binding ? body.binding[1] : 1) * 0.95;
  const area = poly.map(([x, y]) => [x * shrink, y * shrink - (1 - shrink) * 0.015]);
  if (body.through) b.add(box(0.075, 0.34, 0.004, V(0, -0.075, front + 0.005)), darker(color, 0.3), { finish: 'body' });
  if (p[`${pre}Line`]) { // 中央を通る2本の線
    b.part('bind');
    const c = index === 1 || index === 2 ? '#2b2b30' : '#f0e6c4';
    for (const x of [-0.02, 0.02]) {
      const y = spans(area, 0, x);
      if (y.length < 2) continue;
      const [low, high] = [y[0], y[y.length - 1]];
      if (p.real) { // 塗装の線なので、胴の表に沿わせる。浮かせると低くしたピックアップの上に重なる
        const line = new THREE.PlaneGeometry(0.014, high - low, 2, 24).translate(x, (high + low) / 2, 0);
        const at = line.attributes.position;
        for (let v = 0; v < at.count; v++) at.setZ(v, height(at.getX(v), at.getY(v)) + PAINT_LIFT + 0.0005);
        line.computeVertexNormals();
        b.add(line, c, { finish: 'body' });
      } else {
        const line = arched ? new THREE.BoxGeometry(0.014, high - low, 0.002, 1, 32).translate(x, (high + low) / 2, front + 0.0085) : box(0.014, high - low, 0.002, V(x, (high + low) / 2, front + 0.0085));
        for (let v = 0, at = line.attributes.position; arched && v < at.count; v++) at.setZ(v, at.getZ(v) + archAt(at.getX(v), at.getY(v)));
        b.add(line, c, { finish: 'body' });
      }
    }
  }
  b.part('body');
  const acoustic = !bass && body.acoustic;
  if (acoustic) {
    b.add(circle(0.068, 0, 0.0, front + 0.009, 20), '#c9a06a');
    b.add(circle(0.056, 0, 0.0, front + 0.01, 20), DARK);
  }
  for (const outline of open || painted ? [] : holes) topFace(b, outline, 0.006, (x, y) => height(x, y) + PAINT_LIFT, () => new THREE.Color('#1a100c'), 'matte'); // 胴の表に沿わせる
  if (open) {
    const at = body.curves.bridge;
    const feet = bass ? 0 : BRIDGE_FEET[INSIDES[p.gtShape]];
    const box = !bass && INSIDES[p.gtShape] === 'box';
    const airy = Boolean(feet) || box; // 中央に木が無く、左右の穴が1つの空洞につながる
    for (const outlines of airy ? [holes] : holes.map((outline) => [outline])) {
      holePocket(b, outlines, height, {
        poly, bridge: -(at[1] + at[3] / 2) * body.curves.scale / 1000, middle: airy ? 0 : 0.06, wood: p.bareWood || '#d9ae72', fine: detail > 2 ? 0.0105 : 0.018,
        feet, box, grain: solid, label: airy && p.real && LABELS[p.gtShape] ? { model: LABELS[p.gtShape], lefty: p.lefty } : null,
        floor: -rim + (shaped ? 0.014 : 0.005), // 腹を削る形は、削った面より上に
      });
    }
  }
  b.part(painted ? 'drawn' : 'bind'); // 描いた穴は、フチを付けなくても残る
  if (fHoles?.rim && ((chosenBind && !sideBind) || painted)) for (const outline of holes) { // 穴の縁の線
    const line = holeRim(outline, 0.0022); // 穴の外側へ。穴の上に張り出すと浮いて見える
    const { position, normal } = line.attributes;
    const e = 0.001;
    for (let i = 0; i < position.count; i++) { // 高さも光の当たり方も胴の表にそろえ、塗った線に見せる
      const [x, y] = [position.getX(i), position.getY(i)];
      position.setZ(i, height(x, y) + PAINT_LIFT);
      const n = V(height(x - e, y) - height(x + e, y), height(x, y - e) - height(x, y + e), 2 * e).normalize();
      normal.setXYZ(i, n.x, n.y, n.z);
    }
    b.add(line, ...(chosenBind && !sideBind ? bindTone(0) : ['#efece2', { finish: 'body' }]));
  }
  b.part('body');
  if (body.curves?.hole) { // 丸い穴と、まわりの細い輪
    const k = body.curves.scale / 1000;
    const [hx, hy, hr] = body.curves.hole;
    const [rx, ry, rr, rw] = body.curves.rosette;
    const ring = rim + (body.curves.art ? 0.0014 : 0.0028); // 大きなピックガードは、穴のまわりの輪に重なる
    if (!open) b.add(circle(hr * k, hx * k, -hy * k, rim + 0.0028, detail > 1 ? 36 : 16), '#1d1210');
    b.add(new THREE.RingGeometry((rr - rw / 2) * k, (rr + rw / 2) * k, detail > 1 ? 40 : 16).translate(rx * k, -ry * k, ring), '#3b3f42');
  }
  const guard = p[`${pre}Guard`];
  const guardPaint = PICKGUARDS[p[`${pre}GuardColor`]] || plain;
  let guardArea = []; // ピックガードの輪郭
  const overGuard = (x, y) => guardArea.length > 0 && underLine(guardArea, x, y);
  const draped = arched > 0 && !bass && p.gtShape === PRS; // ピックガードをドームに沿わせる形
  b.part('guard');
  const guardFrom = b.size();
  b.sticky(true); // 金属の板、板の絵や線にもステッカーを貼れるようにする
  if (guard) {
    const guardIdx = p[`${pre}GuardColor`];
    const plain = skins && body.curves?.art && [TORTOISE, TORTOISE_PLAIN].includes(guardIdx);
    const guardSkin = plain ? 'guard:redtortoise' : guardFinish(guardIdx, skins);
    const seen = `#${new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.3).getHexString()}`; // デフォルメの透明アクリル。胴の色を淡くする
    // 曲線の形の大・小は絵の曲線のまま使う。ほかは点を胴の内側へ寄せる
    const curve = body.curves && (body.curves.guard || (guard === 2 ? body.curves.guardLarge : guard === 1 ? body.curves.guardSmall : null));
    const round = Boolean(curve) && detail > 2 && p.real; // 大きく映すリアルの板の縁は、胴と同じく曲がりに合わせて割る
    const cut = (d) => (round ? smoothOutline(curveShape(d, body.curves.scale)) : curveShape(d, body.curves.scale));
    const split = (n) => (round ? SMOOTH : n);
    const shape = curve ? cut(curve) : outline(guardPoints(body, guard), false);
    const slideHoles = (p.real && guard === 2 && body.curves?.slideSwitches || []).map(([x, y]) => roundRect(x * body.curves.scale / 1000, -y * body.curves.scale / 1000, ...SLIDE_HOLE.map((v) => v * MM), 0, 2)); // スライドスイッチの穴
    const holed = (face) => { face.holes.push(...slideHoles.map((hole) => new THREE.Path(hole.map(([x, y]) => new THREE.Vector2(x, y))))); return face; };
    holed(shape);
    const fine = body.curves?.guard && !body.curves.guardFine ? [2, 5] : guard === 1 && body.curves?.smallGuard ? [3, 8] : [5, 14]; // 曲線の点が多い形は、1本あたりを粗くする
    // 重ねた板の縁。リアルは斜めに削って下の層を見せる。絵の付く板と、ES-335 のべっ甲は平ら
    const glued = !bass && GLUED_GUARDS.includes(p.gtShape);
    const plies = p.real && !(glued && guardIdx === TORTOISE) && !body.curves?.art && !body.curves?.guardPly ? pliesOf(pre, p[`${pre}Shape`], guard, guardIdx) : null;
    const beveled = plies !== null;
    const line = beveled ? simplify(shape.getPoints(split(detail > 1 ? 16 : 5)).map((v) => [v.x, v.y]), 0.0002) : null; // 滑らかにした分の点を、まっすぐな所で減らす
    const plexi = detail > 2 && p.real && !bass && GRETSCHES.includes(p.gtShape) && (guardIdx < 12 || guardIdx === GOLD_GUARD || METAL_GUARDS.includes(guardIdx)); // 1色の板は、透明アクリルの裏に塗った色
    if (plexi) plexiGuard(b, new THREE.Shape(simplify(shape.getPoints(split(fine[1])).map((v) => [v.x, v.y]), 0.00002).map(([x, y]) => new THREE.Vector2(x, y))), { from: front - 0.0005, top: front + 0.0105 - GUARD_DROP, paint: guardPaint, segments: split(fine[1]) });
    else if (!beveled) {
      const plate = new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false, curveSegments: split(fine[detail > 1 ? 1 : 0]) }).translate(0, 0, front - 0.0015);
      b.add(draped ? finer(plate, 0.02) : plate, guardIdx === CLEAR_GUARD ? seen : guardPaint, { finish: guardSkin });
    }
    // 模様と縁の線は、板の面から少し浮かせる（離れて見てもちらつかないように）
    const rimline = () => shape.getPoints(split(detail > 1 ? 12 : 6)).map((v) => [v.x, v.y]);
    guardArea = rimline();
    // 大きなピックガードのべっ甲は、面の数を抑えるため材質で描く
    const pattern = plain ? null : { [TORTOISE]: tortoise, [TORTOISE_PLAIN]: tortoise, ...(skins ? {} : { [PEARL]: pearl, [AURORA]: aurora, 16: marble(16), 17: marble(17), ...(bursts ? { [CLEAR_GUARD]: (x, y) => burstAt(x, y).lerp(new THREE.Color('#ffffff'), 0.3) } : {}) }) }[guardIdx]; // 質感を分けたときは材質が描く
    if (beveled && floating) b.add(new THREE.ShapeGeometry(new THREE.Shape(line.map(([x, y]) => new THREE.Vector2(x, y)))).translate(0, 0, front - 0.0015), plies[0][1] || guardPaint, { finish: 'guard' }); // 胴から浮く板だけ、裏が見える
    // 隣に付く金属の板（ジャガー・ムスタング・ジャズベース）。写真では、突き合わせる縁に白や黒の層が見えない
    const { controlPath, plates = [], vibrato } = { ...body.curves, ...(guard === 1 && body.curves?.smallGuard) };
    const beside = p.real ? [...[controlPath, ...plates].map((d) => [d, BUTT_GAP]), [vibrato, 4 * MM]].filter(([d]) => d).map(([d, gap]) => [curveShape(d, body.curves.scale).getPoints(12).map((v) => [v.x, v.y]), gap]) : []; // ムスタングの揺れる板は角が丸く、縁から少し離れる
    const butt = beside.length ? (x, y) => beside.some(([area, gap]) => toEdge(area, x, y) < gap) : null;
    const bevel = (high, face) => bevelPlies(b, line, front + GUARD_RIM, front + high, plies, face, front - 0.0015, butt);
    if (pattern) {
      const step = detail > 1 ? (pattern === tortoise ? 0.0028 : [16, 17, AURORA].includes(guardIdx) ? 0.0036 : 0.0055) : 0.014;
      topFace(b, beveled ? bevel(0.0114, { hex: '#ffffff', finish: 'guard', vertex: pattern }) : shape.getPoints(split(detail > 1 ? 10 : 5)).map((v) => [v.x, v.y]), step, () => front + 0.0114, pattern, 'guard', null, slideHoles);
    } else if (beveled) {
      const high = [PEARL, AURORA].includes(guardIdx) ? 0.0114 : 0.0105; // 板の上の部品が載る高さ
      const face = bevel(high, { hex: guardPaint, finish: guardSkin });
      b.add(new THREE.ShapeGeometry(holed(new THREE.Shape(face.map(([x, y]) => new THREE.Vector2(x, y))))).translate(0, 0, front + high), guardPaint, { finish: guardSkin });
    }
    if (beveled) for (const hole of slideHoles) { // 穴の壁
      const [low, high] = [front - 0.0015, front + (pattern || [PEARL, AURORA].includes(guardIdx) ? 0.0114 : 0.0105)];
      b.add(flatMesh(hole.flatMap((v, i) => { const q = hole[(i + 1) % hole.length]; return [...q, low, ...v, low, ...v, high, ...q, low, ...v, high, ...q, high]; })), guardPaint, { finish: 'guard' });
    }
    // ボディとピックガードが同色のとき（白同士・模様付きは除く）、SG や ES-335 と同様に白い縁取りを付ける
    const sameGuard = !pattern && plainGuard(guardIdx) && guardPaint.toLowerCase() !== '#f4f2ee'
      && (guardPaint.toLowerCase() === color.toLowerCase() || (!bursts && COLORS[index]?.toLowerCase() === guardPaint.toLowerCase()));
    if (!beveled && ((body.curves?.guardLine && guardIdx === 1) || (sameGuard && !plexi))) b.add(band(rimline(), 0.0028, front + 0.0114, false, butt), body.curves?.guardLine || '#f4f2ee');
    if (body.curves?.guardPly && guardIdx === 1) for (const d of body.curves.guardPly) guardPlies(b, cut(d).getPoints(split(detail > 1 ? 12 : 6)).map((v) => [v.x, v.y]), front + 0.0112, -1);
    if (guardIdx === TORTOISE && !beveled) flatPlies(b, rimline(), front + 0.0118, glued ? GLUED_PLIES : GUARD_PLIES, 0.0001);
    if (guardIdx === CLEAR_GUARD) b.add(band(rimline(), 0.0016, front + 0.0118), '#f7fbfd', { finish: 'plastic' }); // 光る縁
    if (!beveled && (guardIdx === PEARL || guardIdx === AURORA)) { // 縁の細い白と黒
      b.add(band(rimline(), 0.0038, front + 0.0118), '#ffffff');
      b.add(band(rimline(), 0.0015, front + 0.0121), '#2b2b30');
    }
    if (body.curves?.art) guardArt(b, body.curves.art, body.curves.scale / 1000, front + 0.0123, detail, skins);
    b.sticky(false);
    if (body.curves?.fingerRest) { // 指を掛ける木の棒と、留めるネジ
      const k = body.curves.scale / 1000;
      const [x, y, w, h] = body.curves.fingerRest.map((v) => v * k);
      if (detail > 2) fingerRest(b, x, y, w, h, front + 0.0104, metal);
      else {
        b.add(roundPlate(w, h, 0.0015, 0.009, x + w / 2, -(y + h / 2), front + 0.0104), '#c98f3c', { finish: 'wood' });
        if (detail > 1) b.add(circle(0.0022, x + w / 2, -(y + h / 2), front + 0.0197, 10), darker(metal, 0.3));
      }
    }
  }
  b.sticky(false);
  const lifted = p.real && detail > 1; // 2枚目を柱とネジで浮かせる
  if (guard && body.curves?.guardTier && !lifted) { // 上に浮かせて重ねる2枚目
    const { edge, colour } = { edge: body.curves.guardTier, colour: p[`${pre}GuardColor`] === CLEAR_GUARD ? color : guardPaint };
    const idx = p[`${pre}GuardColor`];
    b.add(new THREE.ExtrudeGeometry(curveShape(edge, body.curves.scale), { depth: 0.0022, bevelEnabled: false, curveSegments: detail > 1 ? 10 : 4 }).translate(0, 0, front + 0.0145), colour, { finish: guardFinish(idx, skins) });
    if (detail > 1) for (const [x, y] of body.curves.screws?.guardTier || []) b.add(cylinder(0.0035, 0.0035, 0.0045, V(), 8).rotateX(PI / 2).translate(x * body.curves.scale / 1000, -y * body.curves.scale / 1000, front + 0.0123), colour); // ネジの下の台
  }
  if (p.real) b.shift(guardFrom, (y, z) => (z - front > 0.004 ? GUARD_DROP : 0)); // ピックガードは実物に近い厚みにする
  if (guard && body.curves?.guardTier && lifted) {
    const idx = p[`${pre}GuardColor`];
    raisedGuard(b, body.curves, { from: front + 0.0105 - GUARD_DROP, area: guardArea, colour: idx === CLEAR_GUARD ? color : guardPaint, finish: guardFinish(idx, skins), shade: plainGuard(idx), metal, screws: p.screws, detail });
  }
  const lg = (guard === 2 && body.curves?.largeGuard) || (guard === 1 && body.curves?.smallGuard);
  const c = lg ? { ...body.curves, ...lg } : body.curves;
  const u = c ? c.scale / 1000 : 0;
  const knobs = lg ? c.knobs.map(([x, y, r]) => [x * u, -y * u, r * u]) : body.knobs;
  const pickups = lg ? c.pickups.map((r) => { const x = (r[0] + r[2] / 2) * u; const y = -(r[1] + r[3] / 2) * u; return [r[5] || (r[3] < r[2] * 0.3 ? 'pill' : 'box'), y, x, r[2] * u, r[3] * u, -(r[4] || 0) * PI / 180]; }) : body.pickups;
  const places = !bass && c ? pickupPlaces(p, pickupSlots(c.pickups, (r) => r[1]).map((r) => pickupSpot(r, u))) : null;
  // 選び直した位置は、形のままのものを外して、選んだ種類を置く
  let puList = pickups;
  /** 高さ y での弦の横の位置。ギターはリアルだけ。磁石を弦の下に並べる（弦は、下の弦の計算と同じ並び） */
  const stringsAt = (y) => {
    if (!bass && !real) return undefined;
    const count = bass ? body.strings || 4 : 6;
    const wide = real ? lerp(real.spread, real.neck[0] * 0.82, (y - body.bridge) / (real.string * unit)) * unit : 0.012 * (count - 1);
    return Array.from({ length: count }, (_, i) => (i / (count - 1) - 0.5) * wide);
  };
  const puNew = [];
  if (places) {
    const order = pickups.map((v, i) => i).sort((a, b) => pickups[b][1] - pickups[a][1]);
    const slotOf = order.length === 3 ? order : [order[0], undefined, order[1]];
    puList = places.flatMap((place, i) => (place?.keep ? [pickups[slotOf[i]]] : []));
    const ys = places.filter((v) => v && (v.keep || v.kind)).map((v) => v.y);
    places.forEach((place, i) => {
      if (!place?.kind) return;
      const near = Math.min(...ys.filter((v) => v !== place.y).map((v) => Math.abs(v - place.y)), 0.045);
      // 斜めのシングルは、もとの傾きのまま
      const slim = ['single', 'rail', 'jaguar', 'capped'].includes(place.kind);
      const turn = slim && slotOf[i] !== undefined ? pickups[slotOf[i]][5] || 0 : 0;
      const colour = puColorOf(p, i);
      const covered = colour === 1 || colour === 6 || (!colour && !PICKUP_BLACK_HUM.includes(p.gtShape));
      const small = slim && PICKUP_HUM_SHAPES.includes(p.gtShape);
      const base = place.kind === 'hum' || place.kind === 'p90' || small ? pickupBase(p, metal) : null; // 色を選んだら枠を付ける
      const framed = p.gtPuRing !== PICKUP_BASE_NONE && (base || small || (place.kind === 'hum' && (covered || PICKUP_RINGS[p.gtShape])));
      const side = place.y <= Math.min(...ys) ? -1 : 1; // ネジの列は、リアだけブリッジ側
      const native = place.kind === 'p90' && c.pickups.find((r) => r[5] === 'p90');
      puNew.push({ ...place, colour, ...(native && { size: [native[2] * u, native[3] * u] }), turn, side, ring: framed ? { color: base || (small && metal) || PICKUP_RINGS[p.gtShape] || DARK, h: Math.max(PICKUP_SIZES.hum[1] + 0.002, near - 0.001) } : null });
    });
  }
  const bridgeSize = lg ? { x: (c.bridge[0] + c.bridge[2] / 2) * u, y: -(c.bridge[1] + c.bridge[3] / 2) * u, w: c.bridge[2] * u, h: c.bridge[3] * u, turn: c.bridge[4] || 0 } : body.bridgeSize;
  const jack = lg?.jack ? [lg.jack[0] * u, -lg.jack[1] * u, lg.jack[2] * u, lg.jack[3] * u, -lg.jack[4] * PI / 180] : body.jack;
  const bridge = lg ? -(lg.saddles !== undefined ? lg.saddles : (c.bridge[1] + c.bridge[3] / 2)) * u : body.bridge;
  if (body.control) {
    const [x, y, w, h] = body.control;
    b.add(box(w, h, p.real ? PLATE_TOP : 0.004, V(x, y, front + (p.real ? PLATE_TOP / 2 : 0.012))), metal);
  }
  const look = c?.knobLook; // 実物の大きさで描くつまみ。top = 上の面の色（'metal' は金具の色）、size = その大きさ、line = 目印の線の色
  // 金属の板。[形, 傾き, x, y]
  const capsuleShape = ([, , w, h]) => {
    const r = Math.min(w, h) * u / 2;
    const half = Math.abs(h - w) * u / 2;
    const tall = h > w;
    return new THREE.Shape().absarc(tall ? 0 : half, tall ? half : 0, r, tall ? 0 : -PI / 2, tall ? PI : PI / 2).absarc(tall ? 0 : -half, tall ? -half : 0, r, tall ? PI : PI / 2, tall ? PI * 2 : PI * 1.5);
  };
  const place = ([x, y, w, h, turn = 0]) => [-turn * PI / 180, (x + w / 2) * u, -(y + h / 2) * u];
  const metalPlates = [
    ...(c?.control ? [[capsuleShape(c.control), ...place(c.control)]] : []),
    ...[c?.controlPath, ...(c?.plates || [])].filter(Boolean).map((d) => [curveShape(d, c.scale), 0, 0, 0]),
  ];
  const plateAreas = metalPlates.map(([shape, turn, x, y]) => shape.getPoints(8).map((v) => [v.x * Math.cos(turn) - v.y * Math.sin(turn) + x, v.x * Math.sin(turn) + v.y * Math.cos(turn) + y]));
  const overPlate = (x, y) => plateAreas.some((area) => underLine(area, x, y));
  const tailDrop = p.real ? 0.006 - PLATE_TOP : 0; // 弦を留める金属の板を薄くした分。板の上の部品と弦も下げる
  // 板の上に描く部品は、この高さの板に合わせて置いてある
  const plateHigh = c?.plates ? 0.0135 : c?.control ? (c.controlTop ? 0.014 : 0.01) : c?.controlPath ? 0.012 : null;
  /** 金属の板を置く。back から high まで。リアルは薄くする */
  const addPlate = ([shape, turn, x, y], back, high, segments) => {
    const [from, to] = p.real ? [0.0015, PLATE_TOP] : [back, high];
    const plate = new THREE.ExtrudeGeometry(shape, { depth: to - from, bevelEnabled: false, curveSegments: segments }).rotateZ(turn).translate(x, y, front + from);
    b.add(arched ? finer(plate, 0.02) : plate, metal);
  };
  const pattern = p[`${pre}GuardColor`];
  const guardTop = [TORTOISE, TORTOISE_PLAIN, PEARL, AURORA].includes(pattern) || MARBLES[pattern] ? 0.0114 : 0.0105; // 柄のある板は、柄の層の分だけ厚い
  /** リアルのつまみを、下の面（ピックガード・金具の板・胴）まで下ろす深さ */
  const knobDrop = (x, y) => {
    const on = overGuard(x, y);
    const under = overPlate(x, y) ? front + PLATE_TOP : on ? front + guardTop - GUARD_DROP : plateHigh !== null || body.control ? front + PLATE_TOP : plainHeight(x, y);
    return Math.max(0, front + 0.013 - under + 0.0001);
  };
  /** 胴にじかに載るつまみを、まわりの面に沿わせる [横の傾き, 縦の傾き, 浮かせる高さ]。水平のままだと、ふくらんだ胴の高い側へ裾がめり込む。shortcut: 回さずに上下へずらすだけなので、側面は傾かない。傾きが20度を超える胴が増えたら回す */
  const knobSlope = (x, y) => {
    if (overPlate(x, y) || overGuard(x, y) && !draped) return [0, 0, 0];
    const r = 13 * MM, n = 16, ring = Array.from({ length: n }, (_, i) => { const a = i / n * PI * 2, [dx, dy] = [Math.cos(a) * r, Math.sin(a) * r]; return [dx, dy, height(x + dx, y + dy) - height(x, y)]; });
    const [sx, sy] = [0, 1].map((k) => ring.reduce((sum, v) => sum + v[k] * v[2], 0) * 2 / n / r / r);
    return [sx, sy, Math.max(0, ...ring.map(([dx, dy, h]) => h - sx * dx - sy * dy))];
  };
  const slopes = []; // つまみごとの knobSlope
  const knobSpans = []; // [始め, 持ち上げる高さ]
  const controls = []; // 組み立てモードで中に入れる電装 { x, y, z, kind, dir, lift }
  const knobsFrom = b.size();
  b.part('knob');
  const owns = []; // 場所ごとのノブの選び方
  for (const [n, [x, y, r]] of knobs.entries()) {
    const full = halfway(pre, bass ? FIVE_OF[p.baShape] ?? p.baShape : p.gtShape, n, knobs.length) ? 0 : FULL;
    const kind = knobAt(p, pre, n);
    const own = { ...p, [`${pre}Knob`]: kind, [`${pre}KnobColor`]: knobColorAt(p, pre, n) };
    owns.push(own);
    const knobFrom = b.size();
    knobSpans.push([knobFrom, overGuard(x, y) && !draped ? guardLift : archAt(x, y)]);
    if (p.making && p.real) controls.push({ x, y, z: front + 0.0134 - knobDrop(x, y), kind: 'pot', lift: () => knobSpans[n][1] });
    if (p.real && (p.making || kind === FaceParts.KNOB_NONE)) { // ノブを付ける前と、ノブなしで見える軸
      b.part(kind === FaceParts.KNOB_NONE ? 'stem' : 'shaft'); // stem = ノブを付けず、ずっと見える軸
      bareShaft(b, { x, y, z: front + 0.013, detail, turn: 0.7 + n * 1.3, solid: Boolean(c?.knurl) });
      b.part('knob');
    }
    const lower = () => { if (p.real) { const d = knobDrop(x, y), [sx, sy, up] = slopes[n] = knobSlope(x, y); b.shift(knobFrom, (py, pz, px) => d - up - sx * (px - x) - sy * (py - y)); } };
    const under = overPlate(x, y) ? metal : overGuard(x, y) && p[`${pre}GuardColor`] !== CLEAR_GUARD ? guardPaint : color;
    if (p.real && chosenKnob(b, own, pre, c, { n, x, y, z: front + 0.013, metal, detail, under, full })) { lower(); continue; } // 形か色を選んだノブ
    if (p.real && detail > 1) { // 実物の形。ストラトは裾の広い樹脂、色の指定が無いものは刻みの付いた金属、ほかは帽子の形
      if (detail > 2 && c?.knobKind) { // 印字まで描く。実物の向きは差し方で1本ずつ違うが、0の位置がわかるようにそろえる
        const { kind: look3, text, small, aim = LINED, ...rest } = c.knobKind;
        const spot = { x, y, z: front + 0.013, lefty: p.lefty };
        if (look3 === 'fluted') flutedKnob(b, { ...spot, turn: aim, ...rest, ...(small?.[n] ? { k: small[n], disc: null } : {}), text: text?.[n] });
        else if (look3 === 'rimmed') rimmedKnob(b, { ...spot, metal });
        else printedKnob(b, look3, { ...spot, turn: full, hex: c.knobColor, ...rest, text: text?.[n] });
        lower();
        continue;
      }
      if (c?.knurl) {
        knurledKnob(b, { kind: c.knurl, x, y, z: front + 0.013, color: metal, detail });
        lower();
        continue;
      }
      if (c?.knobDome) {
        realKnob(b, { kind: 'dome', x, y, z: front + 0.013, r: c.knobDome * u, color: metal });
        lower();
        continue;
      }
      if (c?.knobShape) {
        shapedKnob(b, c.knobShape, { x, y, z: front + 0.013, r, metal, detail, hex: c.knobColor, cap: look?.top === 'metal' ? METAL : look?.top, line: look?.line });
        lower();
        continue;
      }
      const hex = (look ? c.knobColor : c?.knobColor) || metal;
      const plain = sameColor(hex, metal) ? 'knurled' : !bass && p.gtShape === 0 ? 'skirt' : 'hat';
      const cap = look ? (look.top === 'metal' ? darker(metal, 0.18) : look.top) : c?.knobTop ? metal : DARK;
      if (c?.knobClear) clearKnob(b, { x, y, z: front + 0.013, paint: forColor(metal, (m) => (m === METALS[1] ? 'gold' : 'black')), turn: full, lefty: p.lefty }); // 金の金具には金のノブ
      else realKnob(b, { kind: plain, x, y, z: front + 0.013, r: look ? r : 0.016, size: look?.size ?? 0.5, color: hex, cap, line: look?.line });
      lower();
      continue;
    }
    if (look) {
      const round = detail > 1 ? 18 : 8;
      b.add(new THREE.CylinderGeometry(r * 0.94, r, 0.018, round, 1, true).rotateX(PI / 2).translate(x, y, front + 0.022), c.knobColor || metal);
      b.add(circle(r * 0.94, x, y, front + 0.031, round), c.knobColor || metal);
      b.add(circle(r * look.size, x, y, front + 0.032, round), look.top === 'metal' ? darker(metal, 0.18) : look.top);
      if (look.line && detail > 1) b.add(new THREE.PlaneGeometry(r * 0.1, r * 0.7).translate(0, r * 0.4, 0).rotateZ(0.5).translate(x, y, front + 0.0326), look.line);
      lower();
      continue;
    }
    b.add(new THREE.CylinderGeometry(0.016, 0.016, 0.018, 8).rotateX(PI / 2).translate(x, y, front + 0.022), c?.knobColor || metal);
    b.add(circle(0.008, x, y, front + 0.032, 8), c?.knobTop ? metal : DARK);
    if (c?.knobRim) b.add(new THREE.CylinderGeometry(0.0185, 0.0185, 0.006, 10).rotateX(PI / 2).translate(x, y, front + 0.016), metal);
    lower();
  }
  const knobsTo = b.size();
  const knobRanges = knobs.map(([x, y], n) => ({ x, y, tilt: slopes[n] || [0, 0], from: knobSpans[n][0], to: knobSpans[n + 1]?.[0] ?? knobsTo })); // 回すつまみの頂点（instrument_turn.js）
  b.part('pin');
  // ストラップの留め具。胴の下の縁の中央に付ける。下の中央がえぐれた形（左右とも中央より下まで伸びる）は、左の羽の先
  const lowest = poly.reduce((low, q) => (q[1] < low[1] ? q : low));
  const under = spans(poly, 0, 0.001)[0] ?? lowest[1];
  const hollowed = [-1, 1].every((side) => poly.some(([x, y]) => x * side > 0 && y < under - 0.02));
  const [pinX, pinY] = hollowed ? poly.reduce((low, q) => (q[0] < 0 && q[1] < low[1] ? q : low), [0, Infinity]) : [0, under];
  if (p.real && detail > 1) {
    // 下の縁の傾きに合わせて、縁に垂直に立てる。羽の先は真下へ
    const edgeY = (x) => spans(poly, 0, x)[0] ?? pinY;
    const way = V(pinX ? 0 : (edgeY(0.006) - edgeY(-0.006)) / 0.012, -1, 0).normalize();
    // グレッチのビグスビーは、蝶番から側面へ下りる板の上に留める
    const plated = !bass && c?.bigsby && [1, 8].includes(p.gtArm);
    const hingeZ = rim + 0.0045;
    b.part('bridge');
    if (plated) bigsbySidePlate(b, { x: (c.bigsby.hinge[0][0] + c.bigsby.hinge[1][0]) / 2 * u, z: hingeZ, wallAt: (x) => edgeY(x) - flare, bright: mixColor(tailMetal, '#ffffff', 0.3), metal: tailMetal, detail });
    b.part('pin');
    strapPin(b, V(pinX, pinY, plated ? hingeZ - SIDE_PLATE.long * SIDE_PLATE.pin : 0).addScaledVector(way, flare + (plated ? SIDE_PLATE.thick : 0)), way, metal, pinKind(p, pre), detail); // 胴の側面は輪郭より flare だけ外にある
  } else b.add(sphere(V(pinX, pinY, 0), 0.014, 0.014, 0.014, 6, 4), metal);
  /** 曲線の絵の四角 [左, 上, 幅, 高さ, 傾き] を、両端の丸い板にして置く */
  const capsule = ([x, y, w, h, turn = 0], deep, z, hex) => {
    const r = Math.min(w, h) * u / 2;
    const half = Math.abs(h - w) * u / 2;
    const tall = h > w;
    const shape = new THREE.Shape().absarc(tall ? 0 : half, tall ? half : 0, r, tall ? 0 : -PI / 2, tall ? PI : PI / 2).absarc(tall ? 0 : -half, tall ? -half : 0, r, tall ? PI : PI / 2, tall ? PI * 2 : PI * 1.5);
    b.add(new THREE.ExtrudeGeometry(shape, { depth: deep, bevelEnabled: false, curveSegments: detail > 1 ? 10 : 4 }).rotateZ(-turn * PI / 180).translate((x + w / 2) * u, -(y + h / 2) * u, z), hex);
  };
  // 駒を1つずつ描く形は、小さく見せるときだけ1枚の台にまとめる
  const plateBridge = c?.bridgePlate && (detail > 1 || !c.saddleBoxes);
  const hw = detail > 2 ? bridgeKind(p, c, body, bass) : null; // 寄って見るときは、部品を1つずつ描く
  b.part('bridge');
  if (plateBridge && !hw) {
    const s = bridgeSize;
    b.add(box(s.w, s.h, 0.012, V(s.x, s.y, front + 0.005)), metal);
  }
  const bassNew = bass ? bassPlaces(p, c) : [];
  if (bassNew.length) {
    const gone = new Set(bassNew.flatMap((place) => place.rects));
    puList = pickups.filter((v, i) => !gone.has(i));
  }
  // ピックアップ
  const ringColor = bass ? null : pickupBase(p, metal);
  const frame = ringColor || body.frame || metal;
  const noRing = !bass && p.gtPuRing === PICKUP_BASE_NONE;
  /** 枠を外したハムを胴に留める、左右のネジ */
  const directScrews = (x, y) => {
    if (p.screws && detail > 1) for (const [sx, sy] of pickupScrewSpots('hum', x, y)) mountScrew(b, () => slotScrew(b, sx, sy, front + (overGuard(sx, sy) ? 0.0127 : 0.0045), 0.0018, fastener(b, darker(metal, 0.22)), 0));
  };
  b.part('pickup');
  const pickupFrom = b.size();
  const moats = p.real && detail > 2 ? [] : null; // ピックアップの周りの溝。寄って見るときだけ
  b.near = Boolean(moats);
  for (const [kind, y, x = 0, wide, tall, angle] of puList) {
    const put = (w, h, c, z, dy = 0, turn = 0) => b.add(box(w, h, 0.008).rotateZ(turn).translate(x, y + dy, front + z), c);
    /** 枠にあける穴。底は胴やピックガードの面に暗く描く */
    const opening = (w, h, r, open = false) => { // open = むき出しのコイル
      moats?.push({ x, y, w, h, r, gap: 0.003, fill: true, open });
      return moats && [w, h, r];
    };
    const dig = (w, h, r, gap) => moats?.push({ x, y, w, h, r, gap, turn: angle }); // ピックアップの周りの溝
    if (kind === 'pill') { // 1列。磁石の点が6つ
      dig(wide, tall, tall / 2 - 0.0002, 0.0007);
      const h = tall / 2;
      const half = wide / 2 - h;
      const pill = new THREE.Shape().absarc(half, 0, h, -PI / 2, PI / 2).absarc(-half, 0, h, PI / 2, PI * 1.5);
      b.add(new THREE.ExtrudeGeometry(pill, { depth: 0.008, bevelEnabled: false, curveSegments: 6 }).rotateZ(angle).translate(x, y, front + 0.008), c?.pickupColor || '#e6dec3');
      for (let i = 0; i < 6; i++) {
        const d = (i - 2.5) * wide * 0.145;
        magnet(b, x + Math.cos(angle) * d, y + Math.sin(angle) * d, front + 0.0163, c?.pickupColor ? '#a9adb6' : DARK, detail);
      }
    }
    if (kind === 'closed') { // 両端の丸い、磁石の見えないカバー（ムスタング）
      const h = tall / 2 - 0.0001;
      dig(wide, tall, h, 0.0007);
      b.add(roundPlate(wide, tall, h, 0.0064, x, y, front + 0.008, angle, 0.0008), c?.pickupColor || '#e6dec3'); // 上の面は front + 0.016
    }
    if (kind === 'cover' || kind === 'dark') { // 両端の丸いピックアップ。cover は金属のふた
      dig(wide, tall, tall / 2 - 0.0002, 0.0007);
      // 縁は丸く、上は平ら（膨らませると金属の映り込みが波打つ）。上の面は front + 0.018
      const soft = kind === 'cover' ? 0.0022 : 0.0012;
      b.add(coverPlate(wide, tall, tall / 2, 0.008 - soft, soft, 0, x, y, front + 0.01, angle, 10), kind === 'cover' ? metal : DARK);
      for (let i = 0; kind === 'dark' && i < 6; i++) {
        const d = (i - 2.5) * wide * 0.14;
        const [px, py] = [x + Math.cos(angle) * d, y + Math.sin(angle) * d];
        poleHole(b, px, py, front + 0.0183, 0.003);
        b.add(circle(moats ? 0.0026 : 0.0032, px, py, front + (moats ? 0.0186 : 0.0185), moats ? 12 : 6), metal);
      }
    }
    const side = y <= Math.min(...puList.map((v) => v[1])) ? -1 : 1; // ネジの列は、リアだけブリッジ側
    if (kind === 'open' || kind === 'bare') { // ふたの無い2列のコイル。open は黒い枠、bare は枠の色を選んだときだけ枠
      if (noRing || (kind === 'bare' && !ringColor)) {
        if (moats) moats.push({ x, y, w: wide * 0.78, h: tall * 0.86, r: 0.003, fill: true, gap: 0.0013 });
        else put(wide * 0.78, tall * 0.86, DARK, 0.012);
        directScrews(x, y);
      } else if (moats) openPlate(b, wide, tall, 0.0012, 0.008, x, y, front + 0.008, ringColor || '#1f1f24', opening(wide * 0.76 + 0.0026, tall * 0.86 + 0.0022, 0.004, true));
      else put(wide, tall, ringColor || '#1f1f24', 0.012);
      openCoils(b, x, y, wide * 0.76, tall * 0.86, front + 0.016, c?.coils || ['#34343b', '#34343b'], side, detail, moats ? 0.0125 : 0, stringsAt(y));
    }
    if (kind === 'p90') drawPickup(b, { ...p, gtPuColor: puColorOf(p, side < 0 ? 2 : 0) || 2 }, { kind, x, y, turn: 0, side, size: [wide, tall] }, { front, metal, detail, overGuard, moats }); // もとから付く P90。標準は黒
    if (kind === 'jaguar') drawPickup(b, { ...p, gtPuColor: 0 }, { kind, x, y, turn: angle }, { front, metal, detail, overGuard, moats, xs: stringsAt(y) });
    if (kind === 'slab') { // 板の穴から出る、枠なしの金属のカバー。土台を選んだら枠を付ける
      if (ringColor) pickupRing(b, x, y, wide + 0.02, tall + 0.007, front + 0.008, ringColor, p.screws && detail > 1, metal, opening(wide + 0.0018, tall + 0.0018, 0.0064));
      else dig(wide, tall, 0.0055, 0.0009);
      coveredHum(b, x, y, wide, tall, front + (ringColor ? 0.014 : 0.01), metal, side, detail, moats && ringColor ? 0.0055 : 0, stringsAt(y));
    }
    if (kind === 'ring' || kind === 'ringd') { // クリーム色（ringd は黒）の枠に金属のカバー
      if (noRing) { directScrews(x, y); dig(wide * 0.78, tall * 0.84, 0.0055, 0.0009); }
      else pickupRing(b, x, y, wide, tall, front + 0.008, ringColor || (kind === 'ring' ? '#f3e9cc' : DARK), p.screws && detail > 1, metal, opening(wide * 0.78 + 0.0024, tall * 0.84 + 0.0018, 0.0066)); // 穴は、左右のほうがすき間が広い
      const low = p.real && p.gtShape === 7; // V は、カバーが枠から約2mm だけ出る（写真）
      coveredHum(b, x, y, wide * 0.78, tall * 0.84, front + (noRing ? 0.01 : low ? 0.008 : 0.014), metal, side, detail, moats && !noRing ? 0.0055 : 0, stringsAt(y));
    }
    if (kind === 'twin') drawBassPickup(b, { ...p, baPuColor: 0 }, { kind: 'mm', x, y, w: wide, h: tall }, { front, metal, detail, xs: stringsAt(y), overGuard, moats }); // StingRay のハム
    if (kind === 'range') { // テレキャスター・カスタムとデラックスのハム
      dig(wide, tall, 0.004, 0.0008);
      rangeCover(b, x, y, wide, tall, { front, metal, detail, xs: stringsAt(y) });
    }
    if (kind === 'split' || kind === 'long' || kind === 'longLow') { // 黒い角のピックアップと、ネジで留める丸い耳。split は左右、long は上下に耳が付く
      dig(wide, tall, moats ? 0.0018 : 0.0005, 0.0007);
      if (moats) lid(b, wide, tall, 0.0018, x, y, front + 0.008, front + 0.016, '#18171b', { bevel: 0.0008, fine: 3 }); // 角と縁を丸めたカバー
      else put(wide, tall, '#18171b', 0.012);
      const split = kind === 'split';
      const low = body.strings === 5 ? 3 : 2; // split の低い弦の側に入る弦の数
      const over = !split ? stringsAt(y) : x < 0 ? stringsAt(y).slice(0, low) : stringsAt(y).slice(low);
      // 実物のジャズベースの磁石は弦より少し広い。一番外の弦で 1mm 外、内側の弦はその割合だけ外へ
      const wider = real && p.baShape === 1 && over.length === 4 ? 1 + 2 * (span / 864) / (over.at(-1) - over[0]) : 1;
      for (const px of over.map((sx) => sx * wider).flatMap((sx) => [-1, 1].map((s) => sx + s * poleHalf(kind, body.strings === 5)))) { // 弦ごとに、弦をはさむ2つの磁石
        poleHole(b, px, y, front + 0.0163, 0.0028, 10);
        b.add(circle(0.0024, px, y, front + 0.0165, moats ? 10 : detail > 1 ? 8 : 6), metal);
      }
      if (detail > 1) {
        const z = front + (guard && kind !== 'longLow' ? 0.0126 : 0.004);
        const ears = split ? [[-0.5, 0], [0.5, 0]] : [[-0.21, 0.5], [0.21, 0.5], [-0.21, -0.5], [0.21, -0.5]];
        for (const [dx, dy] of ears) {
          const [ex, ey] = [x + dx * wide + (split ? Math.sign(dx) * 2 * u : 0), y + dy * tall];
          earTab(b, 9 * u, ex, ey, front, z, '#18171b', 14);
        }
      }
    }
    if (kind === 'eared') { // 幅の広い1列のカバーと、上下に2つずつの、ネジで留める耳
      dig(wide, tall, 4 * MM, 0.0006);
      if (p.real) { earedCover(b, x, y, wide, tall, front, front + (guard ? 0.0131 : 0.0044), detail, stringsAt(y)); continue; }
      put(wide, tall, '#ebe3c5', 0.012);
      for (let i = 0; i < 6; i++) b.add(circle(0.0028, x + (i - 2.5) * wide * 0.1125, y, front + 0.0165, 6), DARK);
      for (const [dx, dy] of detail > 1 ? [[-0.22, 0.5], [0.22, 0.5], [-0.22, -0.5], [0.22, -0.5]] : []) b.add(circle(7.5 * u, x + dx * wide, y + dy * (tall + 5 * u), front + (guard ? 0.0126 : 0.004), 12), '#e3dabb');
    }
    if (kind === 'oval') { // 両端の丸い黒い台に、ひと回り小さい本体と弦ごとの磁石。ネジは本体の外の台に留まる（51年型のプレベ。復刻2本の正面写真で測った）
      dig(wide, tall, tall / 2 - 0.0002, 0.0008);
      const pill = (w, h, z, deep, hex) => b.add(roundPlate(w, h, h / 2 - 0.0002, deep, x, y, front + z), hex);
      pill(wide, tall, 0.007, 0.006, '#2b2a2f');
      pill(88 * u, 23.5 * u, 0.012, 0.0045, '#151418');
      for (const px of stringsAt(y)) {
        poleHole(b, px, y, front + 0.01655, 0.0034);
        b.add(circle(0.0031, px, y, front + 0.0167, detail > 1 ? 12 : 6), metal);
      }
    }
    if (kind === 'plain') { // 幅の広い1列のカバー
      put(wide, tall, '#ebe3c5', 0.012);
      for (let i = 0; i < 6; i++) b.add(circle(0.0032, x + (i - 2.5) * wide * 0.13, y, front + 0.0165, 6), DARK);
    }
    if (kind === 'tron') filterTron(b, x, y, wide - 0.006, tall, front, metal, p.screws && detail > 1, metal, detail, undefined, tronBase(p, metal));
    if (kind === 'box' && bass && p.baShape === 6) drawTrbxPickup(b, p, x, y, wide, tall, { front, metal, detail, xs: stringsAt(y), moats });
    else if (kind === 'box') { if (!noRing) put(wide, tall, frame, 0.012); put(wide * 0.72, tall * 0.66, DARK, noRing ? 0.012 : 0.016); for (const s of [-1, 1]) put(wide * 0.62, 0.005, metal, noRing ? 0.016 : 0.02, s * tall * 0.16); }
    if (kind === 'higain' || kind === 'toaster') rickPickup(b, kind, x, y, wide, tall, { front, metal, screws: p.screws, detail });
    if (kind.startsWith('bass')) rickBassPickup(b, kind, x, y, wide, tall, { front, metal, detail });
    if (kind === 'covered' || kind === 'coveredHum') coveredPickup(b, kind === 'coveredHum', x, y, wide, tall, { front, metal });
    if (kind === 'single') put(0.086, 0.019, '#f4f1e6', 0.014);
    if (kind === 'slant') { put(0.105, 0.036, metal, 0.012, 0, -0.32); put(0.088, 0.022, DARK, 0.016, 0, -0.32); }
    if (kind === 'lean') { put(0.098, 0.03, metal, 0.012, 0, 0.36); put(0.084, 0.018, '#f4f1e6', 0.016, 0, 0.36); }
    if (kind === 'wide') { put(0.104, 0.04, metal, 0.012); put(0.09, 0.026, '#f4f1e6', 0.016); }
    if (kind === 'thin') put(0.098, 0.018, DARK, 0.015);
    if (kind === 'half') put(0.055, 0.032, DARK, 0.015);
    if (kind === 'big') { put(0.13, 0.072, metal, 0.012); put(0.11, 0.05, DARK, 0.016); }
    if (kind === 'soap') put(0.11, 0.036, DARK, 0.015);
  }
  for (const pu of puNew) drawPickup(b, { ...p, gtPuColor: pu.colour }, pu, { front, metal, detail, overGuard, moats, floating, xs: stringsAt(pu.y) });
  for (const pu of bassNew) if (pu.kind) drawBassPickup(b, p, pu, { front, metal, detail, xs: stringsAt(pu.y), overGuard, moats });
  // 薄くしたピックガードに合わせて、ピックアップも下ろす（耳は胴の面に残す）
  if (p.real) b.shift(pickupFrom, (y, z) => (z - front > 0.006 ? GUARD_DROP : 0));
  // 胴から浮いたピックガードの横にある枠の穴は、底を胴の面に置く。ほかはピックガードがあれば板の上
  b.part('moat');
  const moatFrom = b.size();
  const moatStep = dome || body.arch ? 0.012 : 0.04;
  const sunk = (m) => m.fill && floating && !overGuard(m.x, m.y);
  for (const m of moats?.filter(sunk) || []) moat(b, m, (x, y) => plainHeight(x, y) + 0.0005, moatStep);
  const moatOnGuard = b.size();
  const guardHue = p[`${pre}GuardColor`], moatZ = front + ([TORTOISE, TORTOISE_PLAIN, PEARL, AURORA].includes(guardHue) || MARBLES[guardHue] ? 0.0119 : 0.011) - GUARD_DROP; // 板の上の面のすぐ上。単色の板は柄の板より少し低い
  for (const m of moats?.filter((v) => !sunk(v)) || []) {
    // 枠が、浮いたピックガードの下に隠れるときは、穴の底ではなく、ピックアップの周りの溝だけを板の上に描く
    moat(b, m.fill && floating ? { ...m, fill: m.open, gap: 0, inset: 0.0025 } : m, (x, y) => (overGuard(x, y) ? moatZ : plainHeight(x, y) + 0.0005), moatStep);
  }
  b.part('guard');
  const onGuardFrom = b.size();
  if (c?.control) addPlate(metalPlates[0], c.controlTop ? 0.004 : 0, plateHigh, detail > 1 ? 10 : 4);
  if (c?.controlPath) addPlate(metalPlates[c.control ? 1 : 0], 0.002, 0.012, detail > 1 ? 14 : 5);
  // 細かい部品は数が多いので、厚みのない面で置く（スマートフォンでも重くしない）
  const flatBox = ([x, y, w, h], z, hex) => b.add(new THREE.PlaneGeometry(w * u, h * u).translate((x + w / 2) * u, -(y + h / 2) * u, z), hex);
  // ネジは楽器シミュレーターで選んだときだけ。保存する項目ではない
  /** ピックガードのネジの場所。頭（半径 r mm）が板の縁からはみ出すときは、収まる一番近い所へ寄せる。はみ出すと、板の高さへ持ち上げるときに頭がちぎれる */
  const onGuard = (x, y, r) => {
    const fits = (px, py, room) => Array.from({ length: 16 }, (_, i) => i * PI / 8).every((a) => overGuard(px * u + Math.cos(a) * room * MM, -py * u + Math.sin(a) * room * MM));
    if (!guardArea.length || fits(x, y, r)) return [x, y];
    for (let far = 0.5; far <= 12; far += 0.5) for (let i = 0; i < 24; i++) {
      const [px, py] = [x + Math.cos(i * PI / 12) * far * MM / u, y + Math.sin(i * PI / 12) * far * MM / u];
      if (fits(px, py, r + 0.8)) return [px, py];
    }
    return [x, y];
  };
  const guardScrews = []; // 浮かせた板の上のネジ。板と一緒に持ち上げる
  const lowered = []; // ピックアップのネジの頂点 [始め, 終わり]。ピックアップと同じだけ下ろしてあるので、板の上の部品を下ろすときは飛ばす
  for (let [x, y, raw, holdsPickup] of p.screws && detail > 1 ? screwsOf(p, bass, detail) : []) {
    if (hw && raw === SCREW_Z.bridge) continue; // 駒の台のネジは、ブリッジと一緒に描く
    b.part(holdsPickup || [SCREW_Z.pickup, SCREW_Z.pickupLow, SCREW_Z.ring].includes(raw) ? 'pscrew' : [SCREW_Z.tail, SCREW_Z.bridge, SCREW_Z.bridgePlate].includes(raw) ? 'bscrew' : raw === SCREW_Z.jack ? 'jack' : 'screw'); // 板を留めるネジは、板を胴に載せたあとに締める
    if (hw && raw === SCREW_Z.bridgePlate) raw = 0.0093; // 寄って見るときの薄い板に合わせる
    if (raw === SCREW_Z.guard) [x, y] = onGuard(x, y, 2.7 * (c.screwScale || 1));
    const z = raw === SCREW_Z.onBody ? plainHeight(x * u, -y * u) - front + raw : p.real && (raw === SCREW_Z.pickup || raw === SCREW_Z.ring) ? raw - GUARD_DROP : raw; // ピックアップのネジは上で下ろした分だけ下げる
    const sink = p.real && raw === SCREW_Z.guard ? 0.0011 : raw === SCREW_Z.tail ? tailDrop : 0; // 薄い板の上で浮かないように
    // 後で全体を arched だけ持ち上げるので、胴の面やピックガードに付くネジは差を足しておく
    const onTop = [SCREW_Z.pickup, SCREW_Z.ring, SCREW_Z.bridge, SCREW_Z.tail].includes(raw) || raw === 0.0093;
    const follow = raw === SCREW_Z.tail ? archAt(0, -y * u) - arched : onTop ? 0 : (raw === SCREW_Z.guard ? guardLift : archAt(x * u, -y * u)) - arched;
    if (raw === SCREW_Z.guard) guardScrews.push([x * u, -y * u]);
    b.sticky([SCREW_Z.guard, SCREW_Z.guardTier, SCREW_Z.onBody].includes(raw)); // 板と胴のネジは、ステッカーの下
    if (c?.ringScrews && !c.crossScrews && raw === SCREW_Z.guard) { slotScrew(b, x * u, -y * u, front + z - sink + follow, 0.0019, fastener(b, darker(metal, 0.18)), 1.4, detail > 2 ? 20 : 8); continue; }
    if (p.real) { // 実物は丸く盛り上がった頭にプラスの溝。溝の向きは1本ずつ違う
      const from = b.size();
      const small = c?.crossScrews || raw === SCREW_Z.pickup || raw === SCREW_Z.pickupLow || raw === SCREW_Z.ring;
      domeScrew(b, x * u, -y * u, front + z - sink + follow, (small ? 2.2 : 2.7) * (c.screwScale || 1) * MM, darker(raw === SCREW_Z.tail ? tailMetal : metal, 0.08), x * 1.7 + y * 0.9, detail);
      if (raw === SCREW_Z.pickup || raw === SCREW_Z.ring) lowered.push([from, b.size()]);
      continue;
    }
    b.add(circle(3.1 * u, x * u, -y * u, front + z - sink + follow, 8), darker(metal, 0.22));
    flatBox([x - 2, y - 0.32, 4, 0.64], front + z - sink + follow + 0.0004, darker(metal, 0.36));
  }
  b.sticky(false);
  b.part('guard');
  const screwsTo = b.size();
  const presets = []; // 横へ滑らせる切り替え（ジャズマスター・ジャガー）の、動く部分
  const fitted = (at, kind, dir) => { if (p.making) controls.push({ x: at[0], y: at[1], z: c.plates ? front + PLATE_TOP : at[2] - GUARD_DROP, kind, dir, lift: () => 0 }); }; // 板の裏に付く本体
  const preset = (at, look3) => { fitted(at, 'preset', [1, 0]); const { from, side, travel } = slideSwitch(b, at, look3); presets.push({ kind: 'preset', x: at[0], y: at[1], from, to: b.size(), side, travel: travel * MM }); };
  const rollers = []; // 上の角の回路の、縦に回すつまみ
  const roller = (at, look3) => { fitted(at, 'roller'); const { from } = rollerWheel(b, at, look3); rollers.push({ from, to: b.size(), r: look3.size[1] * MM / 2 }); }; // r = 溝の半分。指で触れる広さ
  if (c?.plates) { // ピックガードと並ぶ金属の板。上の面は、ピックガードの縁の線より少し高くする
    const high = front + 0.0135;
    for (const plate of metalPlates.slice(-c.plates.length)) addPlate(plate, 0.0015, high, detail > 1 ? 8 : 3);
    b.part('switch'); // 切り替えとつまみは、電装の仲間
    if (p.real && detail > 1) { // 実物の形
      c.slides.forEach(([x, y, w, h], i) => preset([(x + w / 2) * u, -(y + h / 2) * u, high], { size: [w * u / MM, h * u / MM], side: i === 1 || i === 2 ? -1 : 1, k: MM, rim: darker(metal, 0.3), detail })); // 初めは、左上がリード、フロントとリアが入り、低音カットは切
      for (const [x, y, w, h] of c.rollers) roller([(x + w / 2) * u, -(y + h / 2) * u, high], { size: [w * u / MM, h * u / MM], k: MM, rim: darker(metal, 0.3), color: '#6b6d74', finish: 'metal', detail });
    } else if (detail > 1) {
      for (const sw of c.slides) { // 横に動かす切り替え。溝と、片側に寄せたつまみ
        const [x, y, w, h] = sw;
        flatBox(sw, high + 0.0008, DARK);
        b.add(box(w * 0.42 * u, h * 0.7 * u, 0.005, V((x + w * 0.68) * u, -(y + h / 2) * u, high + 0.003)), '#4a4c53');
      }
      for (const [x, y, w, h] of c.rollers) { // 縦に回すつまみ。溝の中に刻みのある円盤の縁が見える
        flatBox([x, y, w, h], high + 0.0008, '#16161a');
        for (let i = 0; i < 5; i++) flatBox([x + w * 0.19, y + h * (0.13 + i * 0.16), w * 0.62, h * 0.1], high + 0.0014, '#5b5d65');
      }
    }
  }
  b.part('bridge');
  if (c?.tailplate && !(!bass && [1, 9, 11].includes(p.gtArm))) { // ビグスビーとバーブリッジは、元の弦留めの板を外す
    const plate = curveShape(c.tailplate, c.scale);
    if (p.real && detail > 2) {
      const [x0, y0, x1, y1] = tailSlot(-c.tailEnd * u, c.tailBar[2] / 2 * u, u);
      plate.holes.push(new THREE.Path([[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => new THREE.Vector2(x, y))));
    } else if (c.tailBar && detail > 1) flatBox(c.tailBar, front - tailDrop + 0.0066, darker(tailMetal, 0.18)); // 弦を掛ける棒
    b.add(smoothExtrude(plate, { depth: 0.006 - tailDrop, bevelEnabled: false, curveSegments: detail > 1 ? 14 : 5 }).translate(0, 0, front), tailMetal);
  }
  b.part('switch');
  const slots = detail > 1 && (!c?.switchesOnGuard || guard === 2) ? c?.switches || [] : [];
  for (const sw of slots) {
    if (!p.real) { capsule(sw, 0.01, front + 0.008, sw[5] || DARK); continue; }
    const [x, y, w, h] = sw; // 横長はプリセットの切り替え、縦長は回すつまみ
    const mark = p[`${pre}GuardColor`];
    const at = [(x + w / 2) * u, -(y + h / 2) * u, front + ([TORTOISE, TORTOISE_PLAIN, PEARL, AURORA].includes(mark) || MARBLES[mark] ? 0.0114 : 0.0105)];
    (w > h ? preset : roller)(at, { size: [w * u / MM, h * u / MM], k: MM, rim: '#d8d4c8', color: '#1d1d21', detail });
  }
  b.part('jack');
  if (c?.jackNotch && detail > 2) { // 切り欠きの奥の壁の真ん中に付ける
    const { path: [from, to], step } = c.jackNotch;
    const [dx, dy] = [(to[0] - from[0]) * u, (from[1] - to[1]) * u];
    const way = V(-dy, dx, 0).normalize();
    if (way.y > 0) way.negate();
    const at = V((from[0] + to[0]) / 2 * u, -(from[1] + to[1]) / 2 * u, rim * (step - 1) / 2).addScaledVector(way, flare);
    const turn = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), way);
    b.add(new THREE.LatheGeometry([[8.4, -0.5], [8.4, 0.6], [7.9, 1], [5, 1]].map(([r, h]) => new THREE.Vector2(r * MM, h * MM)), 20).applyQuaternion(turn).translate(at.x, at.y, at.z), metal, { finish: 'metal' });
    const face = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), way);
    socket((geo, hex, finish, more) => b.add(geo.applyQuaternion(face).translate(at.x, at.y, at.z), hex, { finish, ...more }), metal, { from: 1, nut: 1.4, high: 3.4, washer: false });
  }
  if (side) cupJack(b, side, metal);
  if (plated) (c.jackLook ? longJack : plateJack)(b, plated, metal, c.jackLook || c.jackPlateColor);
  b.part('neck');
  if (c?.trussSlot) {
    const [x, y, w, h] = c.trussSlot;
    flatBox(c.trussSlot, front + 0.0005, '#0f0e10');
    b.add(cylinder(0.0042, 0.0042, w * u * 0.5, V(), 12).rotateZ(PI / 2).translate((x + w / 2) * u, -(y + h / 2) * u, front - 0.0012), darker(metal, 0.1), { finish: 'metal' });
  }
  b.part('jack');
  if (well) well.draw(b, plainHeight(...well.hole[0]), metal);
  else if (detail > 2 && c?.jackNut) {
    const [x, y] = jack;
    // 座金を置く面: 金属の板、ピックガード、胴の順に上
    const top = c.plates ? front + 0.0135 : c.controlPath ? front + 0.012 : c.jackOnGuard && guard ? front + ([TORTOISE, TORTOISE_PLAIN].includes(p[`${pre}GuardColor`]) ? 0.0114 : 0.0105) : plainHeight(x, y) - 0.001 + (c.jackLift || 0); // 胴の面は plainHeight の 1mm 下
    faceJack(b, [x, y, top], metal);
  } else if (!plated && jack && (detail > 1 || jack[2] > 0.02)) {
    const [x, y, rx, ry, turn] = jack;
    const onPlate = c?.plates ? 0.0018 : c?.jackOnGuard && guard ? 0.0099 : 0;
    b.add(new THREE.CircleGeometry(1, detail > 1 ? 28 : 12).scale(rx, ry, 1).rotateZ(turn).translate(x, y, front + (c?.controlPath || c?.plates ? 0.0125 : 0.003) + onPlate), c?.jackColor || (onPlate || c?.jackShade ? darker(metal, 0.22) : metal));
    if (c?.jackCup && detail > 1) {
      const [cx, cy, crx, cry, tilt, hx, hy, hr] = c.jackCup;
      b.add(new THREE.CircleGeometry(1, 24).scale(crx * u, cry * u, 1).rotateZ(-tilt * PI / 180).translate(cx * u, -cy * u, front + 0.0036), darker(metal, 0.25));
      b.add(circle(hr * u, hx * u, -hy * u, front + 0.0042, 14), DARK);
    } else b.add(circle(ry * 0.45, x, y, front + (c?.controlPath || c?.plates ? 0.0135 : 0.005) + onPlate, 10), DARK);
  }
  // ピックガードや金属の板の上の部品（ネジ・切り替えなど）も一緒に下ろす
  if (p.real) {
    const lower = (y, z, x) => (z - front <= 0.006 ? 0 : overPlate(x, y) ? plateHigh - PLATE_TOP : overGuard(x, y) ? GUARD_DROP : 0);
    let from = onGuardFrom;
    for (const [a, z] of [...lowered, [b.size(), b.size()]]) { b.shift(from, lower, a); from = z; }
  }
  // 切り替え。傾いた棒が別の面の上へかかっても曲がらないように、1つずつまとめて置く
  const switchSpans = []; // [始め, 持ち上げる高さ(x, y)]
  b.part('switch');
  const switchesFrom = b.size();
  const tipFor = (n) => (p.real ? { ...tipOf(p, pre, n), rod: p.making } : null); // 選んだスイッチの先。rod = 組み立てる途中は、先がかぶさる前の棒を中まで描く
  let tipSpot = null; // 先を付けられるスイッチの1つ目
  const levers3d = [...presets]; // 切り替えの、動く部分の頂点（instrument_turn.js）
  if (c && (!c.switchesOnGuard || guard === 2)) {
    /** 置く面: 金属の板、ピックガード、胴の順に上 */
    const seat = (x, y) => (overPlate(x, y) ? front + (p.real ? PLATE_TOP : plateHigh) : overGuard(x, y) ? front + guardTop - (p.real ? GUARD_DROP : 0) : plainHeight(x, y));
    const put = ([dx, dy], draw, wide = 0.009, kind = 'mini', dir = null) => {
      const [x, y] = [dx * u, -dy * u];
      // ドームの上では、その場所の面の傾きに合わせて一緒に傾ける
      const [sx, sy] = [(archAt(x + 0.008, y) - archAt(x - 0.008, y)) / 0.016, (archAt(x, y + 0.008) - archAt(x, y - 0.008)) / 0.016];
      // 面が膨らんでいる分だけ浮かせて、底の縁が埋まらないようにする
      const high = Math.max(...Array.from({ length: 13 }, (_, i) => { const [ox, oy] = i ? [Math.cos(i * PI / 6) * wide, Math.sin(i * PI / 6) * wide] : [0, 0]; return archAt(x + ox, y + oy) - ox * sx - oy * sy; }));
      const from = switchSpans.length;
      if (p.making) controls.push({ x, y, z: seat(x, y), kind, dir, lift: () => switchSpans[from][1](x, y) });
      switchSpans.push([b.size(), overGuard(x, y) && !draped ? () => guardLift : (px, py) => high + (px - x) * sx + (py - y) * sy]);
      const moving = draw(b, [x, y, seat(x, y)]);
      if (moving?.from !== undefined) levers3d.push({ kind, x, y, dir, ...moving, to: b.size() });
    };
    const levers = c.toggles || (c.toggle ? [c.toggle] : []);
    const [firstTip] = [...levers.map((toggle) => toggle.at), ...(c.slots || []).map(([sx, sy, sw, sh]) => [sx + sw / 2, sy + sh / 2])];
    if (firstTip) tipSpot = { x: firstTip[0] * u, y: -firstTip[1] * u };
    for (const [n, toggle] of levers.entries()) put(toggle.at, (to, at) => toggleSwitch(to, at, { ...toggle, plate: (toggle.plate || 0) * u / MM, plateColor: toggle.plateColor || guardPaint, metal, detail, head: tipFor(n) }), (toggle.plate || 12) * u, 'toggle');
    for (const spot of c.slideSwitches || []) put(spot, (to, at) => mustangSlide(to, at, { k: MM, deep: p.real ? (at[2] - front) / MM - 0.3 : -0.3, detail }), undefined, 'slide', [0, 1]);
    for (const spot of c.miniSwitches || []) put(spot, (to, at) => miniSwitch(to, at, { size: spot[2], lean: c.miniLean, detail }));
    (c.slots || []).forEach(([sx, sy, sw, sh, turn = 0], i) => {
      const [tx, ty, color, kind] = c.tips[i];
      const middle = [sx + sw / 2, sy + sh / 2];
      const angle = -turn * PI / 180;
      const dir = [-Math.sin(angle), Math.cos(angle)]; // 溝の向き（ネックの側）
      const along = (tx - middle[0]) * dir[0] - (ty - middle[1]) * dir[1];
      put([middle[0] + dir[0] * along, middle[1] - dir[1] * along], (to, [x, y, z]) => {
        const groove = capsuleShape([0, 0, sw, sh]);
        const before = to.part(overPlate(x, y) || overGuard(x, y) ? 'guard' : 'switch');
        to.add(new THREE.ShapeGeometry(groove, detail > 1 ? 5 : 2).rotateZ(angle).translate(middle[0] * u, -middle[1] * u, z + 0.0004), '#16161a');
        to.part(before);
        // 溝の真ん中を軸に振れるので、寄っている側へ倒れる
        const moving = { from: to.size(), along: along * u, slot: sh * u };
        leverSwitch(to, [x, y, z], { dir, tilt: 0.1 + along / sh * 0.9, color, kind, metal, detail, head: tipFor(i) });
        return moving;
      }, undefined, 'blade', dir);
    });
  }
  const switchesTo = b.size();
  let held = null; // 弦の高さに合わせて下げない頂点の範囲（胴の板に付いた弦留め）
  let twist = false; // ビグスビーの棒に巻く。弦の端の、より合わせた所を描く
  let drawTail = null; // グレッチの弦留めは、胴の盛り上がりが決まった後で、面に載せて描く
  /** グレッチのビグスビー。弦を留める高さと、駒から先の弦の道 [[y, z, true], …] を返す（z は front からの高さ） */
  function bigsbyTail() {
    const g = c.bigsby;
    const on = (x, y) => height(x, y) - front; // その場所の胴の表
    // 面に沿わせて曲げる板。底が front の所に作る
    const rest = (geo, hex) => {
      const made = finer(geo, 0.02);
      const at = made.attributes.position;
      for (let i = 0; i < at.count; i++) at.setZ(i, at.getZ(i) + on(at.getX(i), at.getY(i)));
      b.add(made, hex, { finish: 'metal' });
    };
    const end = -g.bar[0][1] * u;
    const [left, right] = g.boss.map(([x]) => x * u + Math.sign(x) * 0.0028); // 端の弦に触れないよう、少し外へ
    const base = Math.min(on(left, end), on(right, end)); // 軸受けの下の面
    const shaft = base + 0.012; // 弦を留める軸
    drawTail = () => {
      // ピックガードと重なる所が見分けられるように、弦留めは少し明るくする
      const bright = mixColor(tailMetal, '#ffffff', 0.3);
      const add = (geo, hex = bright) => b.add(geo, hex, { finish: 'metal' });
      const plate = softened(curveShape(g.plate, c.scale), 0.003);
      plate.holes.push(softened(curveShape(g.cut, c.scale), 0.0024));
      rest(smoothNormals(new THREE.ExtrudeGeometry(plate, { depth: 0.0027, bevelEnabled: detail > 1, bevelSize: 0.0018, bevelOffset: -0.001, bevelThickness: 0.002, bevelSegments: detail > 2 ? 4 : 1, curveSegments: detail > 2 ? 3 : 2 }).translate(0, 0, front + 0.0008), true), bright);
      const [[x0, y0], [x1]] = g.hinge.map(([x, y]) => [x * u, -y * u]);
      const hinge = front + on(0, y0) + 0.0045;
      const pin = (from, to, r, hex) => add(rod(V(from, y0, hinge), V(to, y0, hinge), r, detail > 2 ? 16 : 8), hex);
      pin(x0 + 0.0052, x1 - 0.0052, 0.0052); // 蝶番
      pin(x0 - 0.0045, x0 + 0.0045, 0.0052);
      pin(x1 - 0.0045, x1 + 0.0045, 0.0052);
      pin(x0 - 0.0055, x1 + 0.0055, 0.0026, darker(tailMetal, 0.35));
      const pivot = [g.pivot[0] * u + 0.0045, -g.pivot[1] * u + 0.002];
      const spread = spacing * (count - 1);
      const at = { left, right, y: end, z: front + shaft, wide: 0.0118, pivot, cup: front + shaft - 0.002, bright, metal: tailMetal, detail };
      bigsbyFrame(b, { ...at, r: 0.0109, front: front + base - 0.006, foot: front + base - 0.002 });
      const spot = (x, y) => [x * u + 0.0045 - pivot[0], -y * u + 0.002 - pivot[1]];
      bigsbyRocker(b, { ...at, armZ: front + base + 0.034, strings: Array.from({ length: 6 }, (_, i) => (i / 5 - 0.5) * spread), path: g.arm.map(([x, y, half]) => [...spot(x, y), half * u]), grip: g.grip });
    };
    twist = true;
    return { end, tail: bigsbyWrap(end, shaft + 0.0006) }; // 棒の上を通って後ろへ回り、下をくぐって玉へ戻る（写真の張り方）
  }
  /** 別のテールピース。グレッチの固定は、アームなし（0）で G の形を抜いた板。胴の面が決まった後で描き、弦の道もそこで足す */
  const tailKind = bass ? 0 : c?.bigsby ? (p.gtArm >= TAIL.TRAPEZE || !p.gtArm ? p.gtArm || -1 : 0) : p.gtArm >= TAIL.TRAPEZE && !c?.rickBridge ? p.gtArm : 0;
  const swapTail = () => {
    const draw = (on) => {
      const made = tailParts(b, tailKind, { bridge, low, front, metal: tailMetal, detail, step: spacing, posts: body.tail?.w ? body.tail.y : 0, arm: lp ? 54.5 : undefined, on });
      paths?.forEach((path, i) => path.push(...made[i]));
      const holes = throughHoles(tailKind);
      if (holes) backFerrules(b, { bridge, z: -rim - 0.0004, m: spacing / 10.4, xs: Array.from({ length: count }, (_, i) => (i - (count - 1) / 2) * spacing), holes, metal: tailMetal, detail });
      return made[0][0][0];
    };
    if (detail > 2) drawTail = () => draw((x, y) => height(x, y) + raise(y) - front);
    else end = draw((x, y) => height(x, y) - front);
  };
  // ブリッジと弦を留める所。アームを付けるときは置き換える
  b.part('bridge');
  const hardwareFrom = b.size();
  const middle = spans(poly, 0, 0.001);
  const low = middle.length ? middle[0] : bridge - 0.08;
  let end = bridge;
  // 弦を支える位置での弦の間は、下の弦の計算と同じ
  const count = bass ? body.strings || 4 : 6;
  const spacing = real ? real.spread * unit / (count - 1) : bass ? 0.012 : 0.0075;
  // ブリッジは、テールピースと別の部品でも、テールピースの色にそろえる
  const at = { bridge, size: c?.saddleBoxes || c?.bridge ? bridgeSize : null, step: spacing, strings: count, front, metal: bridgeMetal, screws: p.screws, room: bridge - low, wide: (bass ? 0.0045 : 0.0028) * (real ? 0.6 : 1) };
  const plateArmX = spacing * (count - 1) / 2 + (p.gtGuard === 1 ? 0.0068 : -spacing / 2); // 板に差すアームの x。ジャズマスターは1弦と2弦の間、ジャガーは高い弦のすぐ外
  let paths = null; // 弦ごとの、駒の頂点から留める所までの道 [[y, z], …]
  const reach = (...points) => { for (const path of paths) path.push(...points); };
  if (hw === 'pins') { // 木の台、斜めの白いサドル、弦を留めるピン
    b.add(new THREE.ExtrudeGeometry(curveShape(c.woodBridge, c.scale), { depth: 0.01, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.0012, bevelOffset: -0.0012, bevelSegments: 2, curveSegments: 14 }).translate(0, 0, front - 0.0015), '#35241f');
    const [x1, y1, x2, y2] = c.saddle.map((v) => v * c.scale / 1000);
    b.add(box(Math.hypot(x2 - x1, y2 - y1), 0.0034, 0.0122).rotateZ(Math.atan2(y1 - y2, x2 - x1)).translate((x1 + x2) / 2, -(y1 + y2) / 2, front + 0.0156), '#f2ece4');
    b.add(rod(V(x1, -y1, front + 0.0214), V(x2, -y2, front + 0.0214), 0.0017, 8), '#f2ece4');
    const t = bridgeTools(b, bridgeMetal);
    paths = Array.from({ length: count }, (_, i) => {
      const x = (i - (count - 1) / 2) * spacing;
      const sy = -lerp(y1, y2, (x - x1) / (x2 - x1));
      const pin = -(y1 + y2) / 2 - 0.017 - 0.002 * Math.sin(PI * i / (count - 1)); // ピンはゆるい弧に並ぶ
      b.add(cylinder(0.0036, 0.0036, 0.003, V(), 14).rotateX(PI / 2).translate(x, pin, front + 0.011), '#d9cfb8');
      b.add(sphere(V(x, pin, front + 0.0125), 0.0036, 0.0036, 0.0026, 12, 6), '#f2ece4');
      t.dot(0.0012, x, pin, front + 0.0153, DARK);
      t.dot(0.0019, x, pin + 0.0036, front + 0.0103, '#120b09'); // 弦の入る切り欠き
      return [[sy, 0.024], [sy - 0.0022, 0.0225], [pin + 0.0034, 0.0098]];
    });
  } else if (hw === 'rocker') { // 黒い木の台に載る駒の台
    const t = bridgeTools(b, bridgeMetal);
    if (p.gtArm !== 8 && !c.barBridge) t.plate(bridgeSize.w, bridgeSize.h, 0.002, 0, bridge, front, front + 0.0055, '#1f1c22');
    paths = detailedBridge(b, p.gtArm === 8 || c.barBridge ? 'bar' : c.rollerBridge ? 'roller' : 'tom', c, p, { ...at, size: null, width: (c.posts[1][0] - c.posts[0][0]) * u });
    if (tailKind) swapTail();
    else {
      const held = bigsbyTail();
      end = held.end;
      reach(...held.tail);
    }
  } else if (hw) {
    // テレキャスターは、駒を替えてもリアのピックアップの板を残す。6連サドルと3連サドルは駒の台と一体
    if (!bass && c?.bridgeLip && !['tele', 'hard'].includes(hw)) {
      const { x, y, w, h } = bridgeSize;
      const under = p.gtArm === 1; // ビグスビーは、駒もこの板に載る。下の角は大きく丸める
      const [top, low] = [y + h / 2, under ? Math.min(y - h / 2, bridge - 0.016) : bridge + (tremoloOf(hw, p)?.front ?? 20.2) * MM + 0.0015]; // 短い板は、替えた駒の手前まで
      const [half, small, big] = [w / 2, 0.003, under ? 0.017 : 0.003];
      const shape = new THREE.Shape().moveTo(x - half, top - small).quadraticCurveTo(x - half, top, x - half + small, top).lineTo(x + half - small, top).quadraticCurveTo(x + half, top, x + half, top - small)
        .lineTo(x + half, low + big).quadraticCurveTo(x + half, low, x + half - big, low).lineTo(x - half + big, low).quadraticCurveTo(x - half, low, x - half, low + big);
      bridgeTools(b, bridgeMetal).add(new THREE.ExtrudeGeometry(shape, { depth: 0.009, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, front));
    }
    const bridgeFrom = b.size();
    const tremolo = tremoloOf(hw, p), tilts = !bass && ['trem', 'prs', 'floyd'].includes(hw) && FaceParts.hasArm(p); // 台ごと傾くトレモロ
    if (tilts) b.hinge = { kind: hw, y: bridge + tremolo.pivot * MM, z: front + (hw === 'floyd' ? 10.7 * MM : 0.0085) }; // 台を留めるネジか柱の列の、台の上の面。フロイドは図面の、柱に掛かる刃の高さ（instrument_arm.js）
    const sways = !bass && hw === 'offset' && c?.tailplate && FaceParts.hasArm(p); // 弦と一緒に前後へ揺れるブリッジ
    if (sways) b.sway = { y: bridge - 0.001, z: front - SWAY_DEEP * MM };
    paths = tilts || sways ? b.moving(tilts ? 'rock' : 'sway', () => detailedBridge(b, hw, c, p, at)) : detailedBridge(b, hw, c, p, at);
    if (hw === 'wrap' && c?.wrapPlain) { // 棒を斜めに置く。弦を掛ける所も一緒にずらす
      const slope = Math.tan(c.wrapPlain * PI / 180);
      b.shift(bridgeFrom, () => 0, undefined, (y, z, x) => -x * slope);
      paths = paths.map((path, i) => path.map(([y, ...rest]) => [y + (i - (count - 1) / 2) * spacing * slope, ...rest]));
    }
    if (tailKind) swapTail();
    else if (!bass && p.gtArm === 1) {
      const [shaft, press] = bigsby(b, { long: !FENDER_SHAPES.includes(p.gtShape), bridge, low, front, metal: tailMetal, detail, step: spacing });
      end = shaft;
      twist = true;
      reach([press, 0.0154], ...bigsbyWrap(shaft, BIGSBY_SHAFT_Z + 0.0006).map(([y, z]) => [y, z])); // 手前の軸の下をくぐり、奥の軸に巻く
    } else if (p.gtArm === 10) { // 弦は駒から段の溝までまっすぐ下り、段の後ろに掛かる
      end = maestro(b, { bridge, low, front, metal: tailMetal, detail, step: spacing, arm: lp ? 0.0545 : undefined }); // レスポールは、つまみに当たらないよう少し内側
      reach([end + 0.0028, 0.0174], [end - 0.0022, 0.0152], [end - 0.0042, 0.012]);
    } else if (hw === 'offset' || hw === 'mustang' || (['tom', 'bar'].includes(hw) && (p.gtShape === 3 || c?.vibrato))) { // ジャズマスターは、駒を替えても後ろの弦留めを使う
      if (c?.vibrato) {
        end = -c.tailEnd * u;
        reach(...mustangWrap(end));
      } else if (c?.tailplate) { // 弦を留める棒と、板の上の部品
        end = -c.tailEnd * u;
        const from = b.size();
        const [top, first] = [0.006 - tailDrop, c.screws?.tail?.[0]]; // ボタンは左上のネジの近く
        const hole = offsetTail(b, { top: front + top, end, half: c.tailBar[2] / 2 * u, u, metal: tailMetal, step: spacing, count, button: [first[0] * u - 0.0062, -first[1] * u - 0.0105], collar: [plateArmX, -(c.whammy || 143) * u] });
        held = [from, b.size()];
        reach([end, top + hole, true], [end - 0.0025, top + hole, true]);
      }
    } else if (hw === 'rick') {
      end = -c.tailEnd * u;
      const shelf = rickTail(b, rickSwap(c, p.gtArm), { u, front, rim, metal: tailMetal, detail, step: spacing, count, edge: under });
      paths.forEach((path, i) => path.push(shelf(i)));
    } else if (hw === 'headless') {
      end = -c.tailEnd * u;
    } else if ((hw === 'tom' || hw === 'bar') && c?.tailplate) {
      end = -c.tailEnd * u;
      reach([end, 0.009 - tailDrop]);
    } else if (hw === 'tom' || hw === 'bar') { // 後ろで弦を留める棒。形に位置が無ければ、駒から少し後ろ
      end = body.tail?.w ? body.tail.y : Math.max(low + 0.02, bridge - 0.045);
      stopTail(b, body.tail?.w ? body.tail.x : 0, end, front, spacing, count, tailMetal);
      reach([end + 0.0055, 0.0115]); // 棒の手前の穴へ下りる
    }
  } else if (c?.woodBridge) { // 木の台と白いサドル
    b.add(new THREE.ExtrudeGeometry(curveShape(c.woodBridge, c.scale), { depth: 0.01, bevelEnabled: false, curveSegments: detail > 1 ? 12 : 4 }).translate(0, 0, front), '#35241f');
    const [x1, y1, x2, y2] = c.saddle.map((v) => v * c.scale / 1000);
    b.add(rod(V(x1, -y1, front + 0.013), V(x2, -y2, front + 0.013), 0.0032, 4), '#f2ece4');
  } else if (acoustic) {
    b.add(box(0.12, 0.028, 0.012, V(0, bridge, front + 0.012)), ROSE);
    for (let i = 0; i < 6; i++) b.add(sphere(V((i - 2.5) * 0.016, bridge - 0.006, front + 0.02), 0.005, 0.005, 0.005, 5, 4), tailMetal);
  } else if (c?.bigsby) { // 黒い台に載る金具の駒
    const s = bridgeSize;
    b.add(box(s.w, s.h, 0.01, V(0, bridge, front + 0.005)), '#1f1c22');
    b.add(box((c.posts[1][0] - c.posts[0][0]) * u, s.h * 0.85, 0.008, V(0, bridge, front + 0.014)), bridgeMetal);
    for (const q of c.posts) b.add(cylinder(0.0075, 0.0075, 0.014, V(), 12).rotateX(PI / 2).translate(q[0] * u, -q[1] * u, front + 0.015), bridgeMetal);
    for (let i = 0; detail > 1 && i < 6; i++) b.add(box(0.0065, s.h, 0.005, V((i - 2.5) * 0.0105, bridge, front + 0.02)), darker(bridgeMetal, 0.22));
    if (tailKind) swapTail(); else ({ end } = bigsbyTail());
  } else if (tailKind) {
    b.add(box(0.09, 0.016, 0.022, V(0, bridge, front + 0.016)), bridgeMetal);
    swapTail();
  } else if (!bass && p.gtArm === 1) {
    b.add(box(0.09, 0.016, 0.022, V(0, bridge, front + 0.016)), bridgeMetal);
    [end] = bigsby(b, { long: !FENDER_SHAPES.includes(p.gtShape), bridge, low, front, metal: tailMetal, detail });
  } else if (p.gtArm === 10) {
    b.add(box(0.09, 0.016, 0.022, V(0, bridge, front + 0.016)), bridgeMetal);
    end = maestro(b, { bridge, low, front, metal: tailMetal, detail });
  } else if (c?.rounded) {
    capsule(c.bridge, 0.016, front + 0.006, bridgeMetal);
    capsule(c.tail, 0.018, front + 0.005, tailMetal);
    end = body.tail.y;
  } else if (plateBridge) {
    if (c.bridgeLip && detail > 1) flatBox(c.bridgeLip, front + 0.0114, darker(bridgeMetal, 0.25)); // 下の折り返し
    if (c.saddleBoxes) for (const [x, y, w, h] of c.saddleBoxes) b.add(box(w * u, h * u, 0.01, V((x + w / 2) * u, -(y + h / 2) * u, front + 0.016)), c.fiberSaddles || darker(bridgeMetal, 0.25));
    else for (let i = 0; detail > 1 && i < 6; i++) b.add(box(0.0095, 0.022, 0.01, V((i - 2.5) * 0.0115, bridge - 0.006, front + 0.016)), c.saddleColor || '#e4e8ee');
  } else if (c?.bridgeRound) { // 角の丸い皿に、真ちゅうの駒
    capsule(c.bridge, 0.016, front + 0.006, bridgeMetal);
    if (detail > 1) for (const x of [-38.5, 2.5]) b.add(box(37.5 * u, 14 * u, 0.0015, V((x + 18.75) * u, bridge, front + 0.0222)), c.saddleColor);
    if (c.tailplate) end = -c.tailEnd * u;
  } else {
    const size = bridgeSize || { w: bass ? 0.085 : 0.095, h: bass ? 0.045 : 0.02 };
    b.add(box(size.w, size.h, 0.016, V(0, bridge, front + 0.014)), bridgeMetal);
    if (c?.saddleSize && detail > 1) {
      const [w, h, step, dy = 0] = c.saddleSize;
      for (let i = 0; i < 6; i++) b.add(box(w * u, h * u, 0.0015, V((i - 2.5) * step * u, bridge - dy * u, front + 0.0222)), darker(bridgeMetal, 0.25));
    }
    if (c?.rickBridge) {
      end = -c.tailEnd * u;
      if (detail > 1) rickTail(b, rickSwap(c, p.gtArm), { u, front, rim, metal: tailMetal, detail, step: spacing, count, edge: under });
    } else if (c?.vibrato || c?.headless) {
      end = -c.tailEnd * u;
    } else if (body.trapeze) {
      const bottom = low + 0.015;
      b.add(flat(outline([[-0.022, bridge - 0.03], [0.022, bridge - 0.03], [0.05, bottom], [-0.05, bottom]]), front + 0.012), tailMetal);
      end = bridge - 0.04;
    } else if (c?.tailplate) {
      end = -c.tailEnd * u;
    } else if (body.tail?.w) {
      end = body.tail.y;
      b.add(box(body.tail.w, body.tail.h, 0.018, V(body.tail.x, end, front + 0.014)), tailMetal);
    } else if (body.tail) {
      end = Math.max(low + 0.02, bridge - 0.045);
      b.add(rod(V(-0.058, end, front + 0.018), V(0.058, end, front + 0.018), 0.012), tailMetal);
    }
  }
  if (c?.vibrato && ![1, 4, 11].includes(p.gtArm) && detail > 1) { // 6連サドル（裏通し）は揺れる弦留めを使わない
    const from = b.size();
    mustangVibrato(b, c, { u, front, metal: tailMetal, detail, step: spacing, count, hw });
    held = [from, b.size()]; // 棒と玉は、弦と同じ高さのまま。胴に近い部品の押し下げから外す
  }
  if (!bass && ![1, 10].includes(p.gtArm) && p.gtArm < TAIL.TRAPEZE && !c?.bigsby && FaceParts.hasArm(p)) { // ビグスビーとマエストロの腕は本体と一緒に描く
    if (c?.whammy) { // 形ごとの受けに差すアーム
      const [y0, plate] = [-c.whammy * u, front + 0.006 - tailDrop];
      const armX = c.whammyX ? c.whammyX * u : plateArmX;
      if (!held && !(c.vibrato && detail > 1 && p.gtArm !== 11)) b.add(cylinder(0.0046, 0.0046, 0.007, V(), 14).rotateX(PI / 2).translate(armX, y0, plate + 0.0035), darker(tailMetal, 0.18));
      b.hinge = { kind: 'plate', y: y0, z: plate, ...b.hinge, pin: [armX, y0] };
      b.moving('arm', () => drawBentArm(b, ARM_PATH_PLATE.map(([x, y, z]) => V(armX + x * MM, y0 + y * MM, front + z * MM)), tailMetal, c.vibrato ? '#1b1a1e' : '#f2f0ea', detail));
    } else { // 駒の高い弦の側の受けに差す。胴からほぼ直角に立ち上がり、折れてネックの側へ伸びる
      const floyd = hw === 'floyd'; // 受けは台の上にある
      const [x0, y0] = floyd ? floydSocket(bridge, spacing * (count - 1)) : [(bridgeSize?.w ?? spacing * (count - 1) + 0.022) / 2 + 0.005, bridge - 0.015];
      if (!floyd) b.moving('rock', () => { // 台の一部なので、一緒に傾く
        b.add(box(0.012, 0.012, 0.009, V(x0 - 0.005, y0, front + 0.0045)), bridgeMetal);
        b.add(cylinder(0.0052, 0.0052, 0.012, V(), 14).rotateX(PI / 2).translate(x0, y0, front + 0.008), darker(bridgeMetal, 0.18));
      });
      const line = ARM_PATH.map(([x, y, z]) => V(x0 + x * MM, y0 + y * MM, front + z * MM));
      b.hinge = { kind: 'trem', y: bridge + TREMOLO.trem.pivot * MM, z: front + 0.0085, ...b.hinge, pin: [x0, y0] };
      b.moving('arm', () => drawBentArm(b, line, bridgeMetal, p.gtShape <= 1 || p.gtShape === PACIFICA ? '#f2f0ea' : null, detail)); // ストラトとテレは白い持ち手
    }
  }
  // ネックと指板
  const rickBass = bass && RICK_BASSES.includes(p.baShape);
  const setHeel = lp || (p.real && (bass ? rickBass : [5, 6, 7, 8, PRS, ...RICKS, ...SPECIALS].includes(p.gtShape))); // 胴の裏の高さまでネックがなだらかに厚くなる形（レスポール、ES-335、SG、V、エクスプローラー、PRS）
  const blockHeel = !bass && BLOCK_HEEL.includes(p.gtShape);
  const neckSlope = (setHeel || p.real) && !bass ? Math.tan((NECK_ANGLES[p.gtShape] || 0) * PI / 180) : 0;
  const joint = setHeel ? jointOf(poly) : 0; // 胴がネックの付け根で一番上まで来る高さ
  // 指板の端
  const pivot = real ? top - span * fretAt(real.frets) - span * pastOf(real) : base - (c?.boardEnd ?? 0.04);
  // レスポールと ES-335 の胴の下半分の厚み。raise(y) = 表の面が持ち上がる高さ
  const thickBottom = detail > 2 && !bass && THICK_BOTTOM.includes(p.gtShape);
  const ys = poly.map(([, y]) => y);
  const [bottomY, topY] = [Math.min(...ys), Math.max(...ys)];
  const [raiseStart, raiseLength] = [bottomY + (topY - bottomY) * 0.56, (topY - bottomY) * 0.34]; // 厚くし始める高さと、厚みが増えきるまでの長さ
  const raise = (y) => {
    if (!thickBottom) return 0;
    const down = Math.max(0, Math.min(1, (raiseStart - y) / raiseLength));
    return 8 * MM * down * down * (3 - 2 * down);
  };
  // 弦の高さ。nutLow と saddleLow は弦の下の面、lift はブリッジを上げ下げする量
  let strung = null;
  const strings5 = body.strings === 5;
  const mm = real ? span / (bass ? 864 : 648) : MM;
  const rise = real ? boardRise(pre, p[`${pre}Shape`]) : null;
  const sink = !p.real || detail < 3 || !paths ? 0 : rise ? 0.015 - rise * mm : NECK_SINK;
  if (detail > 2 && paths) {
    // 弦ごとに、ナットと12フレットの所の弦高（ACTIONS）を通るまっすぐな線を引き、駒の高さを決める。太い弦ほど高い
    const [thick, thin, nutThick, nutThin] = ACTIONS[bass ? 'bass' : p.gtShape === FaceParts.ACOUSTIC ? 'acoustic' : 'electric'];
    const last = paths.length - 1;
    const fretY = real ? top - span * fretAt(12) : pivot;
    const crownAt = (y) => FRET_TOP - sink - neckSlope * (y - pivot); // フレットの頭
    const nutGaps = paths.map((_, i) => (c?.headless ? (nutThick + nutThin) / 2 : lerp(nutThick, nutThin, i / last)) * mm);
    const nutLows = nutGaps.map((gap) => crownAt(top) + gap);
    const straights = nutLows.map((low, i) => low + (crownAt(fretY) + lerp(thick, thin, i / last) * mm - low) * (top - bridge) / (top - fretY));
    const nutLow = (nutLows[0] + nutLows[last]) / 2; // 中央の弦
    const straight = (straights[0] + straights[last]) / 2;
    const saddleLow = Math.max(straight, SADDLE_MIN - sink + raise(bridge));
    const lift = saddleLow - SADDLE_TOP - raise(bridge);
    const wide = (bass ? (strings5 ? 0.0055 : 0.0045) : 0.0028) * (real ? 0.6 : 1); // 一番太い弦
    const gauges = GAUGES[paths.length].map((g) => g * wide);
    /** 高さ z の部品や弦を、ブリッジと一緒に上げ下げした高さ。胴の面に近い所ほど動かさない */
    const reach = spacing * last / 2;
    const tilt = (x) => (straights[last] - straights[0]) / 2 * Math.max(-1, Math.min(1, x / reach)); // 太い弦の側が高い、駒の傾き
    const lifted = (z, x) => z + (lift + tilt(x)) * Math.max(0, Math.min(1, (z - front) / 0.012));
    strung = { nutLow, nutLows, nutGaps, saddleLow, lift, wide, gauges, lifted };
    const [heldFrom, heldTo] = held || [b.size(), b.size()];
    b.shift(hardwareFrom, (y, z, x) => z - lifted(z, x), heldFrom);
    b.shift(heldTo, (y, z, x) => z - lifted(z, x));
    if (TREMOLO[b.hinge?.kind]) { // 支点も、台と一緒に上げ下げする
      b.hinge.z = lifted(b.hinge.z, 0);
      const { rear = 0, float = 0 } = tremoloOf(hw, p), { y: axis, pin } = b.hinge, slope = rear / 33; // 台の後ろの縁は、支点から約33mm
      const up = (y) => float * MM + slope * (axis - y);
      /** 台を浮かせる高さ。駒は低くして、弦の高さを変えない */
      const rise = (y, z, x) => {
        const [plate, crest] = [0.009, 0.024].map((h) => lifted(front + h, x)), saddle = Math.max(0, Math.min(1, (z - plate) / (crest - plate)));
        return up(y) - saddle * up(Math.max(bridge - 3.5 * MM, Math.min(bridge, y)));
      };
      for (const v of b.moves) { // 胴に近い頂点は、胴の丸みに沿って下がるので、高い所で測る
        const { at, x, y, z } = v.peak, high = lifted(z, x), arm = v.role === 'arm';
        Object.assign(v, { at, z: high + (arm ? up(pin[1]) : rise(y, high, x)) });
        b.shift(v.from, (y2, z2, x2) => -(arm ? up(pin[1]) : rise(y2, z2, x2)), v.to); // アームは、受けと一緒に上がるだけ
        if (!arm && slope) b.lean(v.from, v.to, Math.atan(slope));
      }
      if (float) for (const [from, to] of b.stays) b.shift(from, () => -float * MM, to);
      b.hinge.z += float * MM;
    }
    // ピックアップは、弦に当たらない高さまで低くする
    const lineAt = (y, x) => lerp(saddleLow + tilt(x), nutLow, Math.max(0, y - bridge) / (top - bridge));
    const reachX = (bass ? 0.04 : 0.032);
    let squash = 1;
    b.shift(pickupFrom, (y, z, x) => {
      if (Math.abs(x) < reachX && y > bridge && z - front > 0.004) squash = Math.min(squash, (lineAt(y, x) - raise(y) - 0.0012) / (z - front));
      return 0;
    }, moatFrom);
    b.shift(pickupFrom, (y, z) => Math.max(0, z - front) * (1 - Math.max(0.3, squash)), moatFrom);
    // ネックが倒れる平らな胴とグレッチは、駒に近いほど弦が離れるので、ピックアップと枠を弦に沿って高くする（実物も、駒の側の枠が高い）
    if (neckSlope && (!arched || GRETSCHES.includes(p.gtShape))) b.shift(pickupFrom, (y, z) => -Math.max(0, Math.min(1, (z - front) / 0.012)) * neckSlope * Math.max(0, pivot - y), moatFrom);
    // ベースは、写真で測った高さ（BASS_PICKUP_HIGH）まで、カバーの上を持ち上げる。弦には近づけすぎない。耳と台は板の上に残す
    if (bass && p.real) {
      const pressed = (y) => saddleLow + (FRET_TOP - sink - saddleLow) * (y - bridge) / (pivot - bridge);
      const spots = [...puList.map(([kind, y, x = 0, w, h]) => ({ kind, x, y, w, h })), ...bassNew.filter((v) => v.kind).map((v) => ({ ...v, w: 0.1, h: 0.06 }))];
      const nearest = (x, y) => spots.reduce((best, v) => {
        const far = Math.max(Math.abs(x - v.x) - v.w / 2, Math.abs(y - v.y) - v.h / 2);
        return !best || far < best.far ? { v, far } : best;
      }, null)?.v;
      const above = 0.0055; // 耳や台より高い所だけ動かす
      const tops = new Map();
      b.shift(pickupFrom, (y, z, x) => { const v = nearest(x, y); if (v) tops.set(v, Math.max(tops.get(v) ?? 0, z - front)); return 0; }, moatFrom);
      const high = (BASS_PICKUP_HIGH[p.baShape] ?? 11) * mm;
      b.shift(pickupFrom, (y, z, x) => {
        const v = nearest(x, y);
        return v && z - front > above ? Math.min(0, tops.get(v) - Math.min(high, pressed(v.y) - 2 * mm)) : 0;
      }, moatFrom);
    }
  }
  b.part('neck');
  const neckFrom = b.size();
  // 指板がネックの木より先へ出る長さ。差し込み口とピックアップの穴の間の壁を、実物の厚みに合わせる（ディンキーの胴4本・パシフィカの胴2本の写真で約4〜10mm）
  const overhang = p.making && !bass && [13, 15].includes(p.gtShape) ? 5 * MM : 0;
  let shortAt = null; // 丸い穴のある形の、指板の下の木の範囲と、その端
  let plug = null; // 胴に入る所のネックの木の範囲（楽器工房で、四角い差し込みに替える）
  // SG は、ネックを指板の端（ピックガードの上端）で終える。胴の付け根まで木を伸ばすと、ピックガードに重なる
  const shortNeck = detail > 2 && !bass && p.gtShape === 6;
  const neckWood = neckColor(p, bass);
  // ネックとヘッドの木目は、胴の木目とは別に濃さを選ぶ。柄は樹種で決まる（塗ったネックは胴がナチュラルや板目のときだけ）
  const neckBase = lp || (chosenNeck && !WOOD_HEX.has(chosenNeck)) ? 'body' : 'wood';
  const neckLevel = p[`${pre}NeckGrain`];
  const neckDepth = Math.max(0, neckLevel - 1);
  const woodenNeck = WOOD_HEX.has(neckWood) || (lp && !chosenNeck && Boolean(LP_BACKS[index]));
  const species = lp && !chosenNeck ? MAHOGANY_KIND : neckKindOf(p[`${pre}Wood`], neckWood); // レスポールの標準のネックはマホガニー
  const neckKind = !neckLevel ? 0 : woodenNeck ? species : woodKind || (bareWood(neckBase) ? FaceParts.WOOD_GRAINS[0] : 0);
  const cuts = woodCuts(p, pre);
  const sheen = neckFinishOf(p, pre);
  const sheened = (finish, value = sheen) => (skins && finish ? withSheen(finish, value, bodySheen !== 1) : finish);
  const neckFinish = sheened(skins && neckKind >= NECK_KIND ? `${neckBase}:${neckKind}-${neckDepth}-0-0-0-0-${cuts.neck}` : woodSkin(neckBase, 0, neckKind, neckDepth, neckPaint));
  const headWood = FaceParts.NECK_COLORS[FaceParts.HEAD_WOODS[p[`${pre}Head`] - 4]]; // 選んだ木の色のヘッド
  const headPick = p[`${pre}Head`] >= FaceParts.HEAD_PICK ? p[`${pre}Head`] - FaceParts.HEAD_PICK : null; // 胴の色から選んだヘッドの色
  const pickBurst = headPick === null ? null : burstOf(pre, p[`${pre}Shape`], headPick);
  const headColor = headWood || (headPick === null ? [neckWood, color, '#1f1c22', neckWood][p[`${pre}Head`]] : pickBurst ? pickBurst[Math.floor(pickBurst.length / 2)][1] : STAINS[headPick] ?? COLORS[headPick]);
  // 指板の横のフチの色。白・クリーム・黒は形ごとの色のまま、そのほかの色は胴とそろえる
  const boardBind = bass ? (rickBass ? '#ffffff' : null) : BOARD_BINDS[p.gtShape];
  const boardPick = bind || sideBind;
  const boardEdge = p.real && boardBind ? (boardPick > 3 ? bindColor : boardBind) : null;
  const own = (p.real && headShapeOf(p, pre)?.head) || body.headShape || (body.curves?.head ? (p.real && body.curves.realHead ? { ...body.curves, ...body.curves.realHead } : body.curves) : null); // realHead = リアルだけのヘッドの実寸
  const tilted = Boolean(p.real && real && own && !heelHalf && !c?.headless); // ネックスルーとセットネック。ネックからヘッドまでを1つの面でつなぐ
  const headIsBody = own?.headColor === 'body' || p[`${pre}Head`] === 1;
  const headBursts = headIsBody ? bursts || null : pickBurst || null;
  const headHex = own?.headColor === 'body' ? color : (own?.woodColor && !p[`${pre}Head`]) ? own.woodColor : headColor; // ヘッドの色
  const headEdge = headBursts ? headBursts[0][1] : headHex; // ヘッドの縁とナットの先の色。サンバーストは縁の色
  const sparkle = headIsBody && age === GLITTER ? GLITTER : 0;
  const woodenHead = !headIsBody && WOOD_HEX.has(headHex);
  const figured = headGrain && !FaceParts.WOOD_GRAINS.includes(headGrain); // 虎杢などの杢。下にネックの木目が重なる
  const plainKind = !neckLevel ? 0 : headGrain || (headHex === neckWood && neckKind) || NECK_KINDS[headHex] || NECK_KIND;
  const headKind = woodenHead && !figured ? plainKind : headGrain;
  const headDepth = woodenHead && !figured ? neckDepth : grainDepth;
  const headUnder = woodenHead && figured ? neckLevel : 0;
  const headMetal = metalAt(headIsBody ? index : headPick) || (headHex === neckWood ? neckMetal : 0);
  const headBase = headIsBody || headMetal ? 'body' : headHex === neckWood ? neckFinish.split(':')[0] : headWood || woodenHead ? 'wood' : headGrain ? 'body' : null; // 黒のヘッドは、ナットの先の斜面だけが光って見えないように艶を抑える
  const headSkin = skins && headMetal ? `body:${headKind}-${headDepth}-${sparkle}-0-${headMetal}` : skins && (headKind || sparkle) ? `${headBase}:${headKind}-${headDepth}-${sparkle}${headUnder || headKind >= NECK_KIND ? `-0-0-${headUnder}-${cuts.neck}` : ''}` : headBase;
  const headFinish = headBase === 'wood' ? sheened(headSkin, sheen === 3 ? 2 : 1) : headSkin; // ヘッドの表は、ネックがサテンでもグロスで塗り、オイルのネックでも薄く塗る
  const headFace = p.real && (lp || headEdge !== neckWood || headFinish !== neckFinish) && { edge: headEdge, finish: headFinish }; // ヘッドは表だけを塗り、横と裏はネックと同じ色（リアル）
  const headBack = p.real ? neckFinish : headIsBody || headGrain ? headFinish : null; // その横と裏の質感
  const headPaint = headPainter({ bursts: headBursts, hex: headHex, grain: skins ? 0 : sketchGrain(headGrain), draw: drawGrain, pale: isPale(new THREE.Color(headHex).convertLinearToSRGB()), finish: headFinish || undefined, detail });
  const inlay = inlayOf(p, pre, body.curves, skins);
  const board = FaceParts.BOARD_COLORS[p[`${pre}Neck`]] || MAPLE;
  const strings = bass ? body.strings || 4 : 6;
  const width = real ? real.neck[0] * unit : strings === 5 ? 0.064 : 0.052;
  // 貼り合わせのネックの濃い木。木の色と、縁から透けるサンバーストのときだけ見える
  const stripeCuts = (tilted || body.curves.neckSeam) && detail > 1 && (body.curves.neckSeam || body.curves.neckStripes)?.map((v) => v * width / own.nut[2]);
  const neckCuts = stripeCuts && stripeCuts.slice(0, 1); // ネックは中央の濃い木だけ。両脇の濃い木はヘッドだけにある（330 と 360 の裏の写真）
  const sheer = (hex, burst) => (WOOD_HEX.has(hex) ? (hex === MAPLE ? '#8a5c38' : darker(hex, 0.45)) : burst ? darker(hex, 0.55) : null);
  const neckDark = stripeCuts && (body.curves.neckSeam && p[`${pre}Wood`] === NECK_BODY && SHEER_ORANGE === index ? darker(neckWood, 0.68) : sheer(neckWood, p[`${pre}Wood`] === NECK_BODY && bursts));
  /** ネックの裏のサンバースト（4001）。中央が橙で、両脇と、胴とヘッドの手前は縁の色。幅と長さは裏の写真から */
  const neckShade = tongue && body.curves.neckBurst === index && p[`${pre}Wood`] === NECK_BODY ? (x, y) => {
    const along = smooth((y - tongue.joint - tongue.peak - 0.007) / 0.027) * smooth((top - HEAD_BLEND - y) / (HEAD_JOIN - HEAD_BLEND));
    return burstMix(new THREE.Color(), bursts, stops, 0.66 * along * (1 - smooth((Math.abs(x) / tongue.half(y) - 0.1) / 0.7)));
  } : null;
  const headDark = stripeCuts && !body.curves.neckSeam && (headBursts || woodenHead || FaceParts.WOOD_GRAINS.includes(headGrain)) ? darker(headEdge, 0.55) : null;
  const gap = real ? width * 0.82 / (strings - 1) : bass ? 0.012 : 0.0075; // 糸巻きの手前での弦の間
  const xs = Array.from({ length: strings }, (_, i) => (i - (strings - 1) / 2) * gap);
  const boardLevel = p[`${pre}BoardGrain`];
  const boardFinish = sheened(skins && boardLevel ? `wood:${BOARD_KINDS[p[`${pre}Neck`]] ?? NECK_KIND}-${boardLevel - 1}-0-0-0-0-${cuts.board}` : 'wood', boardSheenOf(p, pre));
  const boardFrom = b.size();
  const [boardDeep, past] = lp ? [LP_BOARD_DEEP, 0.00015] : [BOARD_DEEP, 0]; // 木に重なる分は、ちらつかないようにわずかに外へ出す
  /** 高さ y での、指板の下の木の厚み。胴へ向かって厚くなる */
  const shaft = (y) => {
    if (!real) return heelHalf ? SHAFT_DEEP : HEAD_BACK;
    if (lp) return HEAD_BACK;
    const [thin, thick] = NECK_THICK[pre];
    const [y1, y12] = [1, 12].map((n) => top - span * fretAt(n));
    const deep = (thin + (thick - thin) * (y1 - y) / (y1 - y12)) * mm - BOARD_DEEP;
    return deep;
  };
  const grey = p[`${pre}Neck`] === 3 && detail > 1 && !skins; // グレーブラウン指板の細い縦木目（材質が木目を描かないとき）
  if (real) { // 実物の割合。ネックは胴へ向かって広がり、フレットの間は狭くなる
    const reach = span * fretAt(real.frets);
    const foot = top - reach - span * pastOf(real); // 指板の端
    const wide = (y) => width + (real.neck[1] * unit - width) * (top - y) / (top - foot);
    const taper = (low, high, trim, deep, z, hex, finish) => b.add(new THREE.ExtrudeGeometry(outline([[-wide(low) / 2 + trim, low], [wide(low) / 2 - trim, low], [wide(high) / 2 - trim, high], [-wide(high) / 2 + trim, high]], false), { depth: deep, bevelEnabled: false }).translate(0, 0, z), hex, { finish });
    const round = detail > 2 ? 16 : 12; // 断面の丸みの細かさ
    if (p.real) { // ヘッドの手前で裏をなめらかに厚くして、ヘッドの裏の高さにつなぐ
      const join = top - HEAD_JOIN;
      const finish = { finish: neckFinish };
      const high = front + 0.015 - BOARD_DEEP; // ネックの木の上の面
      if (heelHalf) { // 胴に差し込む所は厚く角ばった断面にして、そこから指板の側へなだらかに薄く丸くする
        const { end } = heelOf(poly, pre, heelHalf, body.curves);
        const deep = (y) => shaft(y) + (HEEL_DEEP - shaft(y)) * Math.max(0, 1 - Math.max(0, y - end) / HEEL_FLARE) ** 2.2;
        const square = (y) => 1 - smooth((y - end) / 0.035);
        const ease = end + HEEL_FLARE;
        b.add(roundNeck(wide, foot + BOARD_CORNER * mm + overhang, end, high, HEEL_DEEP, round, 1, () => 1, !p.making), neckWood, finish); // 組み立てる途中は、付け根の端もふさぐ
        b.add(roundNeck(wide, end, ease, high, deep, round, detail > 2 ? 14 : 8, square, true), neckWood, finish);
        b.add(roundNeck(wide, ease, top - HEAD_EASE, high, shaft, round, 1, () => 0, true), neckWood, finish); // この先は curveHead でヘッドまでつなぐ
      } else {
        if (setHeel) { // ヒール: 付け根に向かって胴の裏の高さまで厚く、角ばった断面になる。ネックの角度で下がる分は引いておく
          // レスポールのほかは、胴の裏の丸い縁がネックより出っ張らないように、縁の分だけ先まで厚いままにする
          const lip = lp ? 0 : flare;
          const full = high + rim - neckSlope * (joint - foot);
          // 胴の裏の面と重なってちらつかないように、胴の中はわずかに浅く、胴の外はわずかに深くする
          const skim = (y) => (lp ? 0 : lerp(-0.0003, 0.0002, smooth((y - joint) / 0.001)));
          const ledge = body.curves.heelLedge; // 胴の裏より step だけ奥に引っ込んだ平らな面が、先の丸い形でネックの側へ伸びるヒール（PRS）
          const block = blockHeel && !ledge;
          // 塊のヒール [脇の角, 先, 先の平らさ]。ネックの裏から塊の先の縁へ、すくうように厚くなる。長さと丸みは裏の写真から
          const [side, peak, corner] = ({ 16: [0.03, 0.034, 0.92], 17: [0.03, 0.036, 0.88], 18: [0.031, 0.044, 0.82], 19: [0.031, 0.044, 0.82] })[p.gtShape] || [];
          const scoop = block ? { from: joint + peak + 0.0015, run: 0.034 } : null;
          const turns = 15; // 薄くなる所を割る数
          const heel = body.curves.heelBlock; // 胴の裏から step だけ低い段を flat の長さ続けてから、run の長さで薄くする
          const deep = (y) => shaft(y) + (heel ? (full - heel.step - shaft(y)) * Math.max(0, 1 - Math.max(0, y - joint - lip - heel.flat) / heel.run) ** 2.4 : scoop ? (full - neckSlope * (scoop.from - joint) - 0.0017 - shaft(y)) * Math.max(0, 1 - Math.max(0, y - scoop.from) / scoop.run) ** 3 : (full + skim(y) - shaft(y)) * Math.max(0, 1 - Math.max(0, y - joint - lip) / LP_HEEL) ** 2.4);
          // 付け根が斜めの形は、低いほうの角まで厚くして段を作らない
          const low = lp ? joint - 0.001 : Math.max(joint - 0.02, Math.min(...[-1, 1].map((s) => spans(poly, 0, s * wide(joint) * 0.48).at(-1) ?? joint))) - 0.001;
          plug = [b.size()];
          addWood(b, roundNeck(wide, shortNeck ? foot : Math.min(base, foot), low, high, shaft, round), [neckWood, neckFinish, neckDark], neckCuts);
          plug.push(b.size());
          const rows = [low, joint, joint + 0.001, joint + lip, ...Array.from({ length: turns }, (_, i) => joint + lip + LP_HEEL * (i + 1) / turns), joint + lip + LP_HEEL * 1.3, join];
          if (lip < 0.001) rows.splice(2, 2); // 縁の丸みが無い形は、輪の順が逆になって継ぎ目に筋が出るので抜く
          if (heel) rows.splice(4, rows.length - 5, ...Array.from({ length: 16 }, (_, i) => joint + lip + heel.flat + heel.run * i / 15), joint + lip + heel.flat + heel.run * 1.3);
          if (scoop) rows.splice(4, rows.length - 5, scoop.from - 0.004, ...Array.from({ length: 15 }, (_, i) => scoop.from + scoop.run * (i / 14) ** 1.5));
          if (tongue) { // 舌の上は、胴の表から指板までの木をまっすぐ足す。舌の先からは、ネックの裏へすくう
            taper(low, joint + tongue.side, 0, high - rim + thick + 0.002, rim - thick - 0.002, neckWood, neckFinish);
            addWood(b, neckScoop({ wide, tip: tongueTip(tongue, 16), back: thick - rim, run: 0.034, join, high, deep: shaft, sides: round * 2, steps: detail > 1 ? 16 : 6 }), [neckWood, neckFinish, neckDark, neckShade], neckCuts);
          } else if (ledge) { // 平らな面は板から抜き、その先の縁からネックの裏へ、ひと続きにすくう
            const edge = 0.001; // 縁の面取り
            const back = ledge.step - rim; // 胴の裏の面から step だけ奥に引っ込む
            const lift = (y) => neckSlope * (y - foot); // ネックの角度で倒れる分を先に戻して、胴の裏と平行にそろえる
            const tipOf = (n, grow) => tongueTip({ ...ledge, joint, half: (y) => wide(y) / 2 }, n, grow);
            const half = tipOf(detail > 1 ? 14 : 6, -edge).map((v) => [v.x, v.y]);
            const face = outline([[-wide(low) / 2 + edge, low], [wide(low) / 2 - edge, low], ...half, ...half.slice(0, -1).reverse().map(([x, y]) => [-x, y])], false);
            const plate = smoothNormals(new THREE.ExtrudeGeometry(face, { depth: high - back - edge, bevelEnabled: true, bevelSize: edge, bevelThickness: edge, bevelSegments: 1 }), true).translate(0, 0, back + edge); // 面取りを細かく割ると、weld で平らな面の光り方まで曲がる
            const [at, way] = [plate.attributes.position, plate.attributes.normal];
            for (let i = 0; i < at.count; i++) {
              if (Math.abs(way.getX(i)) > 0.9) way.setXYZ(i, Math.sign(way.getX(i)), 0, 0); // 脇の平らな面は、面取りに引かれずに neckScoop の脇へ続ける
              if (at.getZ(i) < back + edge * 1.5) at.setZ(i, at.getZ(i) + lift(at.getY(i)));
            }
            addWood(b, plate, [neckWood, neckFinish, neckDark], neckCuts);
            addWood(b, neckScoop({ wide, tip: tipOf(16, 0), back: (y) => back + edge + lift(y), run: ledge.run, join, high, deep: shaft, sides: round * 2, steps: detail > 1 ? 16 : 6 }), [neckWood, neckFinish, neckDark], neckCuts);
          } else addWood(b, roundNeck(wide, low, join, high, deep, round, rows, (y) => heel ? 0.75 * smooth(1 - (y - joint - lip - heel.flat) / heel.run) : (block ? 0 : lp ? 0.7 : 1) * smooth(1 - (y - joint - lip) / 0.04)), [neckWood, neckFinish, neckDark], neckCuts);
          if (block) { // リッケンバッカー: ネックの裏から段になって出る、先の丸い塊
            const trim = 0.0015;
            const at = (y) => wide(y) / 2 - trim;
            const heel = new THREE.Shape().moveTo(-at(low), low).lineTo(at(low), low).lineTo(at(joint + side), joint + side).quadraticCurveTo(at(joint + peak) * corner, joint + peak, 0, joint + peak).quadraticCurveTo(-at(joint + peak) * corner, joint + peak, -at(joint + side), joint + side);
            const z = 0.0003 - rim; // 胴の裏の面と重なってちらつかないように、わずかに浅くする
            addWood(b, smoothNormals(new THREE.ExtrudeGeometry(heel, { depth: high - 0.008 - z, bevelEnabled: true, bevelSize: trim, bevelThickness: trim, bevelSegments: detail > 1 ? 3 : 1, curveSegments: detail > 1 ? 10 : 4 }), true).translate(0, 0, z + trim)
              .applyMatrix4(new THREE.Matrix4().makeShear(0, 0, 0, neckSlope, 0, 0)).translate(0, 0, -neckSlope * foot), [neckWood, neckFinish, neckDark], neckCuts); // ネックの角度で倒れる分を先に戻して、胴の裏と同じ面にそろえる
          }
        } else {
          const cut = p.making && detail > 2 ? spans(poly, 0, 0).at(-1) : null; // 組み立てる途中は、胴に入る所を分けておく
          const part = (from, to) => addWood(b, roundNeck(wide, from, to, high, shaft, body.curves.heelCap && detail > 2 ? HEEL_SIDES : round), [neckWood, neckFinish, neckDark], neckCuts); // 指板の端まで木を通して、下を空けない
          if (cut) plug = [b.size()];
          if (mouth) shortAt = [b.size()];
          if (cut) part(Math.min(base, foot), cut);
          plug?.push(b.size());
          part(cut ?? Math.min(base, foot), join);
          shortAt?.push(b.size(), Math.min(base, foot) + 1 * MM);
        }
        // グレッチ: 胴の上のネックは後でドームの高さまで持ち上がり、縁の近くは下が空くので、胴の表まで木を足す
        if (arched && GRETSCHES.includes(p.gtShape)) taper(foot + BOARD_CORNER * mm, spans(poly, 0, 0).at(-1) - 0.001, width * 0.08, high - 0.004 - (rim - arched - 0.001), rim - arched - 0.001, neckWood, neckFinish);
        const heelFrom = b.size();
        if (body.curves.heelCap) cappedHeel(b, { wide, joint: spans(poly, 0, 0).at(-1), high, deep: shaft, rim, cap: body.curves.heelCap.map((v) => (v > 0 ? v * unit : v)), color: neckWood, finish: neckFinish, capColor: bind ? bindColor : neckWood, line: bind && Boolean(body.plies), seam: body.curves.neckSeam && neckDark && { cuts: neckCuts, dark: neckDark }, detail });
        // ネックの角度で下がる分を先に戻して、ふたを胴の裏とそろえる。指板に近い所ほど動かさない
        if (body.curves.heelCap && neckSlope) b.shift(heelFrom, (y, z) => {
          const under = high - shaft(y);
          return -neckSlope * Math.max(0, y - pivot) * Math.max(0, Math.min(1, (under - z) / (under + rim)));
        });
        const flat = (y) => 0.8 * smooth((y - top + 0.04) / 0.04); // ヘッドの平らな裏へ、先だけ角を立てる
        if (tilted) addWood(b, roundNeck(wide, join, top - HEAD_BLEND, high, shaft, round, neckShade ? 5 : 1, () => 0, true), [neckWood, neckFinish, neckDark, neckShade], neckCuts); // この先は neckToTilted でヘッドまでつなぐ
        else addWood(b, roundNeck(wide, join, top, high, shaft, round, 6, flat, 'end'), [neckWood, neckFinish, neckDark], neckCuts);
        // ヘッドの下の端の丸みが溝に見えないように、少し重ねる
        const face = front + 0.0022; // ヘッドの面の高さ
        if (!tilted && !body.curves.headless) { // ナットの先は、指板の下の高さから一段低いヘッドの面へ丸く下りる
        const ramp = new THREE.Shape().moveTo(top, face - 0.0052).lineTo(top, high).quadraticCurveTo(top + 0.006, face + 0.0001, top + 0.03, face).lineTo(top + 0.03, face - 0.0052);
        b.add(new THREE.ExtrudeGeometry(ramp, { depth: width, bevelEnabled: false, curveSegments: 4 }).translate(0, 0, -width / 2).applyMatrix4(new THREE.Matrix4().makeBasis(V(0, 1, 0), V(0, 0, 1), V(1, 0, 0))), headEdge, { finish: headFinish });
        }
      }
    } else taper(base, top, 0, 0.022, front - 0.019, neckWood, neckFinish);
    b.part('board');
    if (p.real) { // 上の縁と胴の側の角は、実物の写真に合わせて丸める
      const fine = detail > 2 ? 4 : 1;
      const bolt = heelHalf && !boardEdge; // ボルトオンの指板は、胴の側の端が少し丸く張り出す。下のネックの木も同じ形にする
      const end = boardEnd({ half: wide(foot) / 2 + past, foot, sag: bolt && !real.straight ? BOARD_SAG : 0, corner: (bolt ? BOARD_CORNER : BOARD_ROLL) * mm, fine });
      // 組み立てる途中は、ナットの置き場を空ける。指板はナットの手前で終わり、ナットはネックの木に載る。ナットの先にも指板が残る形は、指板に掘った溝になり、底にも指板が残る
      const seat = p.making && detail > 2 && own && !body.curves.headless && !nutOf(p, pre, c)?.lock ? top + NUT_PAST - own.nut[3] * width / own.nut[2] : top;
      const [rim, face, tip] = boardPlate({ end, half: wide(seat) / 2 + past, top: seat, z0: front + 0.015 - boardDeep, z1: front + 0.015, roll: BOARD_ROLL * mm, inset: boardEdge ? BOARD_BIND : undefined, fine });
      b.add(rim, boardEdge || board, !boardEdge ? { finish: boardFinish } : boardPick > 3 && bindFinish ? { finish: bindFinish } : {});
      b.add(face, board, { finish: boardFinish });
      const strip = (low, high, half, z) => new THREE.ShapeGeometry(new THREE.Shape([[-half(low), low], [half(low), low], [half(high), high], [-half(high), high]].map(([x, y]) => new THREE.Vector2(x, y)))).translate(0, 0, z);
      const under = front + 0.015 - BOARD_DEEP; // ネックの木の上の面
      if (seat < top) {
        b.add(tip, board, { finish: boardFinish });
        if (own.boardLip) { // 溝の底と、その両脇
          const half = (y) => wide(y) / 2 + past;
          const floor = under + SLOT_FLOOR * mm;
          b.add(strip(seat, top, half, floor), board, { finish: boardFinish });
          for (const s of [-1, 1]) b.add(flatMesh([[seat, under], [top, under], [top, floor], [seat, under], [top, floor], [seat, floor]].flatMap(([y, z]) => [s * half(y), y, z])), board, { finish: boardFinish });
          b.part('slot'); // 溝を掘る前の指板。ナットを付けるまで溝を埋めて見せる（instrument_stage.js）
          const flush = [[-half(seat), seat, -1, 0], [half(seat), seat, 1, 0]];
          for (const g of boardPlate({ end: flush, half: half(top), top, z0: floor, z1: front + 0.015, roll: BOARD_ROLL * mm, fine }).slice(0, 2)) b.add(g, board, { finish: boardFinish });
        }
      }
      b.part(p.making ? 'neck' : 'board'); // 指板の下の木
      if (p.making && detail > 2) { // 指板が載る前に見える、ネックの上の面。元からある面と重なってちらつかないように、わずかに下げる
        const from = heelHalf ? foot + BOARD_CORNER * mm + overhang : joint || spans(poly, 0, 0).at(-1);
        addWood(b, strip(from, top, (y) => wide(y) / 2, under - 0.00005), [neckWood, neckFinish, neckDark, neckShade], neckCuts);
      }
      if (bolt) b.add(smoothNormals(new THREE.ExtrudeGeometry(outline([...end.map(([x, y]) => [x, y + overhang]), [wide(foot) / 2, foot + BOARD_CORNER * mm + overhang], [-wide(foot) / 2, foot + BOARD_CORNER * mm + overhang]], false), { depth: HEEL_DEEP, bevelEnabled: false }).translate(0, 0, front + 0.015 - BOARD_DEEP - HEEL_DEEP), true), neckWood, { finish: neckFinish });
      b.part('board');
    }
    else taper(foot, top, 0.0005, 0.012, front + 0.003, board, boardFinish);
    if (p.real) b.crown(boardFrom, front + 0.015, width * BOARD_ROUND);
    if (grey) for (const dx of [-0.016, -0.007, 0.005, 0.014]) b.add(box(0.0022, top - foot - 0.004, 0.0002, V(dx, (top + foot) / 2, front + 0.015)), '#6f6158');
    b.part('fret');
    for (let i = 1; fret && i <= real.frets; i++) { const y = top - span * fretAt(i); if (p.real) b.add(fretWire(wide(y) - (boardEdge && body.curves.nibs ? BOARD_BIND * 2 : 0.0014), detail).translate(0, y, front + 0.015), fret, fretLook); else b.add(box(wide(y) - 0.001, 0.003, 0.003, V(0, y, front + 0.016)), fret, fretLook); }
    b.part('inlay');
    if (inlay) fretMarks(b, { ...body.curves, frets: real.frets }, inlay, { top, length: reach, front, width: wide(top - span / 2), dot: span * 0.005, half: (y) => wide(y) / 2 - (boardEdge ? BOARD_BIND : 0.0005) });
    b.part('board');
    if (p.real && detail > 2) sideDots(b, { top, span, frets: real.frets, wide: (y) => wide(y) + past * 2, z: front + 0.015 - boardDeep * (SEAM_DOTS[pre].includes(p[`${pre}Shape`]) ? 1 : 0.5), under: boardEdge || board, radius: (bass ? 1.25 : 1) * MM, first: !bass && GRETSCHES.includes(p.gtShape) });
    b.part('neck');
  } else {
    const over = shortNeck ? base - SG_NECK_END : c?.boardEnd ?? 0.04; // 指板がネックの付け根より下へ出る長さ
    const start = shortNeck ? base - over : base; // ネックの木の下の端
    if (p.real) b.add(roundNeck(() => width, base - over, top, front + 0.003, 0.022), neckWood, { finish: neckFinish });
    else b.add(box(width, top - start, 0.022, V(0, (top + start) / 2, front - 0.008)), neckWood, { finish: neckFinish });
    b.add(box(width - 0.004, length + over, 0.012, V(0, base + (length - over) / 2, front + 0.009)), board, { finish: boardFinish });
    if (p.real) b.crown(boardFrom, front + 0.015, width * BOARD_ROUND);
    if (grey) {
      for (const dx of [-0.016, -0.007, 0.005, 0.014]) b.add(box(0.0022, length + over - 0.004, 0.0002, V(dx, base + (length - over) / 2, front + 0.015)), '#6f6158');
    }
    const frets = bass ? 8 : 6;
    for (let i = 1; fret && i <= frets; i++) {
      const y = top - (top - start) * i / (frets + 1);
      b.add(p.real ? fretWire(width - 0.004, detail).translate(0, y, front + 0.015) : box(width - 0.004, 0.005, 0.003, V(0, y, front + 0.016)), fret, fretLook);
    }
    if (inlay) fretMarks(b, body.curves, inlay, { top, length: top - start, front, width }); // SG は指板が短いぶん、インレイとフレットも詰める
  }
  /** 高さ y でのネックの幅 */
  const neckAt = (y) => (real ? width + (real.neck[1] * unit - width) * (top - y) / (top - (top - span * fretAt(real.frets) - span * pastOf(real))) : width);
  // ストラトとプレベの一枚物のメイプルネックは、裏の中央に濃い木の筋が入る
  if (p.real && (bass ? p.baShape : p.gtShape) === 0 && board === MAPLE && neckWood === MAPLE) {
    const line = box(0.006, top - HEAD_JOIN - base - 0.005, 0.0008, V(0, (top - HEAD_JOIN + base) / 2, front + 0.015 - BOARD_DEEP - 0.0002));
    for (let v = 0, at = line.attributes.position; v < at.count; v++) at.setZ(v, at.getZ(v) - shaft(at.getY(v))); // 太さの変わるネックの裏に沿わせる
    b.add(line, '#8a5a33', { finish: sheened('wood') });
  }
  const nutPick = p.real ? nutOf(p, pre, c) : null;
  const headLift = real && !heelHalf && !c?.headless ? HEAD_BACK - shaft(top) : 0; // ヘッドの裏を、細くしたネックの裏の高さへ上げる分
  const faceLift = Math.min(headLift, 0.0118 - BOARD_DEEP); // 表は指板の下の面より上げない。その分ヘッドは薄くなる
  const headLine = tilted && curveShape(own.head, width / own.nut[2] * 1000).getPoints(14).map((v) => [v.x, v.y * (own.headScaleY || 1)]);
  const slopeEnd = tilted && !own.rod && !own.ramp ? headJoin(headLine).flat : 0;
  const slope = (y) => nutSlope(y, slopeEnd); // ナットの先の坂
  const edged = own?.headEdge || [0.002, 0.003];
  const headPiece = tilted && tiltedHead(headLine, { top, front, wide: neckAt, shaft, lift: headLift, faceLift, detail, slope, edge: edged, band: Boolean(headFace || headPaint) });
  if (tilted && detail > 2 && body.curves.neckLines && neckWood === MAPLE) neckLines(b, { finish: sheened('wood'), top, from: spans(poly, 0, 0).at(-1) - 0.004, at: body.curves.neckLines, outline: headLine,
    back: (x, y) => (y > top - HEAD_BLEND ? headPiece.back(x, y - top) : front + 0.015 - BOARD_DEEP - shaft(y) * depthAt(x * 2 / neckAt(y))),
  });
  if (p.real) b.weld(neckFrom);
  b.far = false; // ヘッドは写る
  // ヘッドと糸巻き
  const headFrom = b.size();
  const head = HEADS[(bass ? BASS_HEADS : GUITAR_HEADS)[p[`${pre}Shape`]]];
  if (c?.headless) headClamp(b, { top, front, width, unit: real ? unit : u, board, wood: neckWood, finish: neckFinish, xs: Array.from({ length: strings }, (_, i) => (i - (strings - 1) / 2) * width * 0.82 / (strings - 1)), metal, detail, high: strung ? FRET_TOP + strung.nutGaps[0] : 0.022, gauges: strung?.gauges, skinOf });
  else if (own) curveHead(b, p.real ? { ...own, tuner: pegOf(p, pre, own), nutPick } : own, { top, front, width, face: headFace, color: headFace ? neckWood : headHex, edgeColor, paint: headPaint, metal, detail, finish: headBack, neck: heelHalf && { wide: neckAt, shaft, color: neckWood, finish: neckFinish }, real: p.real, shellLater: tilted, stripes: headDark && { cuts: stripeCuts, shade: new THREE.Color(0.34, 0.2, 0.14) }, bent: Boolean(headAngleOf(p, pre)), slope, bass, nutTop: strung ? FRET_TOP + strung.nutGaps[0] : undefined, slots: p.real && strung && { xs, gauges: strung.gauges, lows: strung.nutGaps.map((gap) => FRET_TOP + gap), board, boardFinish, making: p.making }, skinOf }); // 弦はナットの溝に収まる
  else {
    const hShape = curveShape(head.d, 1);
    b.add(new THREE.ExtrudeGeometry(hShape, { depth: p.real ? 0.011 : 0.022, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.004, bevelOffset: p.real ? -0.003 : 0, bevelSegments: detail, curveSegments: detail > 1 ? 14 : 5 }).translate(0, top, front - (p.real ? 0.012 : 0.023)), headFace ? neckWood : headBursts ? edgeColor : headColor, { finish: headBack });
    if (headFace) b.add(new THREE.ExtrudeGeometry(hShape, { depth: 0.0011, bevelEnabled: false, curveSegments: detail > 1 ? 14 : 5 }).translate(0, top, front + 0.002), headEdge, { finish: headFinish });
    if (headPaint) headPaint(b, hShape.getPoints(detail > 1 ? 18 : 8).map((v) => [v.x, v.y + top]), () => front + 0.0032);
  }
  if (p.real && heelHalf) b.weld(neckFrom, top - HEAD_EASE); // ネックと curveHead の継ぎ目
  if (p.real && real && !heelHalf && !c?.headless && !tilted) { // ヘッドの下の端の丸みが溝に見えないように、ヘッドの色で少し重ねる
    const high = front + 0.015 - BOARD_DEEP;
    const face = front + 0.0022;
    const side = headFace ? neckWood : headEdge;
    b.add(roundNeck(() => width - 0.0004, top, top + 0.007, face, (y) => HEAD_BACK + (y > top ? -0.0006 : 0.0002) - (high - face), detail > 2 ? 24 : 8, 1, () => 0.8), side, { finish: headBack || 'wood' });
  }
  b.part('neck');
  if (p[`${pre}BindHead`] && bindColor && !c?.headless) { // ヘッドのフチ
    const k = own ? width / own.nut[2] * 1000 : 1;
    const sy = own?.headScaleY || 1;
    const line = curveShape(own ? own.head : head.d, k).getPoints(detail > 1 ? 14 : 5).map((v) => [v.x, v.y * sy]);
    const join = heelHalf && own ? headJoin(line) : null;
    const floor = (y) => (join ? join.face(y, front) : front + (own ? 0.0026 : 0.0032) + (p.real ? slope(y) : 0)) + 0.0008;
    // リアルは、ナットの所で指板の横のフチと同じ高さから始める（実物はフチが段差なく続く）
    const height = (y) => floor(y) + (p.real && BOARD_BINDS[p[`${pre}Shape`]] && !bass ? Math.max(0, front + 0.015 - floor(0)) * Math.max(0, 1 - y / 0.014) ** 2 : 0);
    const finish = { finish: bindFinish || 'plastic' };
    const lines = bindLines?.head || [];
    lines.reduceRight((wide, [w, dark], i) => { // 胴と同じく、広い帯から順に重ねる
      b.add(headBinding(line, { top, height: (y) => height(y) - BIND_STEP * (i + 1), floor, out: 0, wide, flat: true }), dark ? bindLineColor(bindPick) : bindGap || bindColor, dark || bindGap ? { finish: 'plastic' } : finish);
      return wide - w;
    }, HEAD_BIND + lineWidth(lines));
    b.add(headBinding(line, { top, height, floor, out: p.real ? 0 : own ? 0.002 : 0.003 }), bindColor, finish);
  }
  b.part('peg');
  // 片側に並ぶ形は低い弦の側、左右に分かれる形は半分ずつ（5本は低い側を3つ）
  const posts = own ? own.pegs.map(([x, y]) => [x * width / own.nut[2], top - y * width / own.nut[2] * (own.headScaleY || 1)]) : [];
  const sides = own || c?.headless ? [] : head.oneSide ? [[-1, strings]] : [[-1, Math.ceil(strings / 2)], [1, Math.floor(strings / 2)]];
  for (const [s, pegs] of sides) {
    for (let i = 0; i < pegs; i++) {
      const [x, first, step] = head.pegs;
      b.add(sphere(V(s * x, top + first + i * step, front - 0.012), bass ? 0.022 : 0.014, bass ? 0.015 : 0.0085, bass ? 0.002 : 0.005, 8, 6), metal);
      b.add(circle(0.0045, s * head.post, top + first + i * step, front + 0.004, 6), metal);
      posts.push([s * head.post, top + first + i * step]);
    }
  }
  const fan = real ? real.spread * unit / (strings - 1) - gap : 0; // 弦を支える位置までに広がる分
  // ヘッドは形ごとの角度でネックから後ろへ倒れる。NECK_ANGLES の形（リアル）はネックも胴に対して倒れる
  const headK = own ? width / own.nut[2] : 0;
  const five = own?.sides && { sides: own.sides, wrap: (['bassOpen', 'bassHood'].includes(own.tuner.kind) ? 6.2 : 4.6) * (own.tuner.size || 1) * headK, guide: own.guide || 'step', k: headK, metal, detail,
    guides: p.real && detail > 1 ? (own.retainers || []).map(([x, y]) => [x * headK, top - y * headK]) : [] };
  const stringsFrom = b.size();
  b.part('string');
  if (!strung) { // 小さく映すときは、同じ太さの弦を同じ高さに張る
    for (let i = 0; i < strings; i++) for (const [from, to] of neckSlope ? [[paths?.[i][0][0] ?? end, pivot], [pivot, top]] : [[paths?.[i][0][0] ?? end, top]]) {
      const g = box(bass ? 0.0045 : 0.0028, to - from, 0.002, V(xs[i], (to + from) / 2, front + 0.024));
      if (real) { // 下の端だけ外へ寄せる
        const at = g.attributes.position;
        for (let v = 0; v < at.count; v++) at.setX(v, xs[i] + (at.getX(v) - xs[i]) * 0.6 + (i - (strings - 1) / 2) * fan * Math.min(1, (top - at.getY(v)) / span));
      }
      b.add(g, skinOf(i).hex, { finish: skinOf(i).finish });
    }
    paths?.forEach((path, i) => strandTail(b, (i - (strings - 1) / 2) * spacing, path, front, at.wide, undefined, false, skinOf(i)));
    headStrings(b, posts, { top, front, oneSide: own?.oneSide, five, xs, skinOf });
  } else { // ヘッド側の弦は、ネックと一緒に倒す
    headStrings(b, posts, { top, front, oneSide: own?.oneSide, five, xs, heights: strung.gauges.map((g, i) => FRET_TOP + strung.nutGaps[i] + g / 2), radii: strung.gauges.map((g) => g / 2), held: nutPick?.lock && NUT_LOCK, skinOf });
  }
  if (headLift) { // 表はナットの所で指板の下の面のまま、先へ行くほど裏と同じだけ上がる
    const rear = front - 0.016;
    b.shift(headFrom, (y, z) => {
      const s = slope(y - top);
      const t = Math.max(0, Math.min(1, (z - rear) / (front + 0.0026 + s - rear))); // 裏 0〜表 1
      return -lerp(headLift, faceLift * (1 - s / slope(0)), t);
    }, stringsFrom);
    const [high, low] = [front + FRET_TOP, front + 0.008]; // 弦はナットの所を動かさず、糸巻きの側だけ上げる
    b.shift(stringsFrom, (y, z) => (y < top ? 0 : -faceLift * Math.max(0, Math.min(1, (high - z) / (high - low)))));
  }
  if (tilted) {
    b.part('neck');
    addShell(b, headPiece, [neckWood, neckFinish, neckDark], [headFace ? neckWood : headEdge, headBack, headFace || body.curves.neckSeam ? neckDark : headDark], [headEdge, headFinish, headDark], stripeCuts);
    b.weld(neckFrom, top - HEAD_BLEND);
  }
  if (nutPick?.lock && strung && own) { // ヘッドを上げた後に、弦の高さへ置く
    b.part('nut');
    lockNut(b, { top, front, width, lows: strung.nutGaps.map((gap) => FRET_TOP + gap), xs, gauges: strung.gauges, mm: width / own.nut[2], metal });
  }
  const headAngle = headAngleOf(p, pre) * PI / 180;
  if (neckSlope || headAngle) {
    const slope = Math.tan(headAngle) * (bass ? BASS_SCALE : 1); // ベースは後で x と y だけ大きくするので、先に足しておく
    const knee = 0.035; // この幅の曲線で、ネックの裏からヘッドの裏へ曲げる
    const bend = (d) => (d >= knee ? d : d <= -knee ? 0 : (d + knee) ** 2 / (4 * knee));
    if (real && detail > 2 && body.curves?.neckLines) b.refine(top - knee, top + knee, 0.012); // 曲がる所を細かく割り、裏の筋が木に埋もれないようにする
    const lean = (y, z = front) => {
      const back = Math.max(0, Math.min(1, (front + headLift - z) / 0.012));
      return neckSlope * Math.max(0, y - pivot) + slope * lerp(Math.max(0, y - top), bend(y - top), back);
    };
    // 倒したヘッドは、厚みの向き（先端の縁、横の面、糸巻きの軸）もヘッドの面に垂直にする。表の面の見た目は変えない
    const total = headAngle ? neckSlope + Math.tan(headAngle) : 0;
    const square = total / (1 + total * total) / (bass ? BASS_SCALE : 1); // ベースは後で y だけ大きくなる
    b.shift(neckFrom, lean, undefined, (y, z) => square * (front - z) * Math.max(0, Math.min(1, (y - top) / knee)));
  }
  b.part('body');
  const backFrom = b.size();
  if (p.real) backDetails(b, { skin: woodSkin('body', age), pre, shapeIndex: p[`${pre}Shape`], poly, body, rim, front, neckHalf: heelHalf ?? (real ? real.neck[1] * unit : width) / 2, color: edgeColor, metal, detail, contour: shaped, belly: carve?.belly, tint: backTint, backEdge, lid: !bass && p.gtLid ? lidLook(p.gtGuardColor, guardPaint) : null, plate: plateOf(p, pre, c), lefty: p.lefty, open: Boolean(p.flow), coarse: p.frontOnly });
  b.part('lid');
  b.sticky(true); // 裏の蓋とそのネジも、ステッカーの下
  const lids = [];
  if (p.real && detail > 1 && body.curves?.lids) lids.push(...backLids(b, body.curves, rim + (shaped ? BACK_LAYER : 0), metal, ['trem', 'prs', 'floyd'].includes(bridgeKind(p, c, body, bass))));
  if (lp) lids.push(...lesPaulBack(b, { poly, body, rim, neckHalf: neckAt(joint) / 2, metal, pin: !p.real || detail < 2 }));
  if (!bass && p.gtShape === PRS) lids.push(...prsBack(b, { body, rim, metal, detail, trem: [0, 2, 3].includes(p.gtArm), holes: { y: bridge - 0.0085, xs: Array.from({ length: 6 }, (_, i) => (i - 2.5) * spacing) } })); // 弦の穴は、表の駒の弦が入る穴の真裏
  b.sticky(false);
  b.part('bridge');
  // テレキャスは、表の板の穴の真裏に一列（アームの付く駒や別のテールピースでは裏に通さない）
  const plateThrough = (c?.through || (p.gtShape === 14 && hw === 'hard')) && !tailKind && (hw === 'tele' || hw === 'hard') && paths;
  const backZ = -rim - (shaped ? BACK_LAYER : 0);
  if (p.real && detail > 1 && plateThrough) {
    const m = spacing / 10.4, y = paths.reduce((sum, path) => sum + path.at(-1)[0], 0) / paths.length;
    backFerrules(b, { bridge: y, z: backZ - 0.0002, m, xs: paths.map((_, i) => (i - (paths.length - 1) / 2) * spacing), holes: paths.map(() => 0), metal, detail });
  }
  if (p.real && detail > 1 && c?.ferrules) for (const x of stringsAt(bridge) || Array.from({ length: strings }, (_, i) => (i - (strings - 1) / 2) * spacing)) { // 弦の端を受ける丸い金具（裏から通す形）
    const disc = (r, deep, hex) => b.add(new THREE.CylinderGeometry(r, r, 0.001, 18).rotateX(PI / 2).translate(x, -c.ferrules * u, backZ - deep), hex);
    disc(0.0068, 0.0004, metal);
    disc(0.0046, 0.0008, darker(metal, 0.2));
    disc(0.0024, 0.0012, '#141416');
  }
  b.part('lid');
  b.sticky(true);
  if (p.real && detail > 2 && bass && p.baShape === 6) lids.push(...trbxBack(b, { body, rim, metal }));
  if (p.real && !bass && p.gtShape === 11) lids.push(...revstarBack(b, { body, rim, metal, detail, pin: pinKind(p, pre) }));
  b.sticky(false);
  b.part('pin');
  if (setHeel && !lp && !blockHeel && !tongue && !body.curves.heelBlock) strapButton(b, 0, body.curves.heelPin ? body.curves.heelPin * u : joint - 0.022, -rim, metal, p.real && detail > 1 && pinKind(p, pre), detail); // ES-335、SG、V、エクスプローラーは付け根のすぐ下
  // 肩や角の側面のストラップピン。位置の指定が無い形は、低い弦の側のいちばん高い所に付く
  const strapX = body.curves?.strapAt ? body.curves.strapAt * body.curves.scale / 1000
    : lp ? -(neckAt(joint) / 2 + 0.05)
      : body.curves && (bass || [0, 1, 3, PRS, 13, 14, PACIFICA, ...RICKS].includes(p.gtShape)) ? poly.reduce((top, q) => (q[0] < 0 && q[1] > top[1] ? q : top), [0, -Infinity])[0] : null;
  if (p.real && detail > 1 && body.curves?.strapBack) { // 角の裏の面に、面に垂直に立てる
    const [x, y] = body.curves.strapBack.map((v, i) => (i ? -v : v) * body.curves.scale / 1000);
    const drop = hollow?.drop || (() => 0);
    const e = 0.002;
    const way = V((drop(x - e, y) - drop(x + e, y)) / (2 * e), (drop(x, y - e) - drop(x, y + e)) / (2 * e), -1).normalize();
    strapPin(b, V(x, y, drop(x, y) - rim), way, metal, pinKind(p, pre), detail);
  }
  if (p.real && strapX !== null && detail > 1) {
    const edgeY = (x) => spans(poly, 0, x).at(-1);
    const [left, y, right] = [edgeY(strapX - 0.004), edgeY(strapX), edgeY(strapX + 0.004)];
    const way = V((left - right) / 0.008 || 0, 1, 0).normalize(); // 縁に垂直
    strapPin(b, V(strapX, y, 0).addScaledVector(way, flare), way, metal, pinKind(p, pre), detail);
  }
  b.part('lid');
  b.sticky(true);
  if (p.real && !bass && p.gtShape === 8) lids.push(...explorerBack(b, { knobs, rim, metal, lid: body.curves.knobLid, u: body.curves.scale / 1000 }));
  b.sticky(false);
  // アーチトップと浮かせたピックガード。胴の上の部品を、盛り上がりの分だけ持ち上げる（側面と裏は動かさない）
  let guardRise = () => 0; // 板をさらに持ち上げる高さ
  const tailTop = bridge - 0.015; // ここから下が弦留めの側。ブリッジは途中で分けない
  const along = (y) => (y < tailTop ? archAt(0, y) : arched);
  // ネックとヘッドを胴へ沈める。胴の中の裏側は動かさない
  if (sink) b.shift(neckFrom, (y, z) => sink * Math.max(Math.max(0, Math.min(1, (z + rim) / rim)), smooth((y - topY) / 0.05)), backFrom);
  if (arched || floating) {
    const onFace = (z) => z > rim - 0.004;
    const lift = (from, to, by) => b.shift(from, (y, z, x) => (onFace(z) ? -by(x, y, z) : 0), to);
    // 部品の底は胴の面まで届かせて、ドームとの間にすき間を作らない
    const seated = (x, y, z) => (z - front < 0.003 ? archAt(x, y) : arched);
    // グレッチの板は、2つのピックアップの枠の耳に載る。それぞれの耳とネジの一番高い所を通る傾きにする
    if (floating && neckSlope && GRETSCHES.includes(p.gtShape)) {
      const rest = [];
      b.shift(pickupFrom, (y, z, x) => {
        const i = pickups.findIndex(([, py, , , h]) => Math.abs(y - py) < h / 2 + 0.004);
        if (i < 0 || !overGuard(x, y) || Math.abs(x - (pickups[i][2] || 0)) < pickups[i][3] / 2 - 0.0028) return 0; // カバーは板の切り欠きに入る
        if (!(rest[i]?.z > z)) rest[i] = { y, z };
        return 0;
      }, moatFrom);
      const [low, high] = [rest.at(-1), rest[0]]; // ネック側と駒側
      if (low && high && low !== high) {
        const slope = Math.max(0, (high.z - low.z) / (low.y - high.y));
        const under = Math.max(low.z, high.z - slope * (low.y - high.y)) - front + GUARD_OVER_RING;
        guardRise = (y) => under - FLOAT_GAP[p.gtShape] + slope * (low.y - y);
      }
    }
    lift(guardFrom, knobsFrom, draped ? (x, y) => archAt(x, y) : (x, y) => guardLift + guardRise(y));
    knobSpans.forEach(([from, by], i) => lift(from, knobSpans[i + 1]?.[0] ?? knobsTo, () => by));
    lift(screwsTo, onGuardFrom, seated); // ピックアップ
    lift(pickupFrom, moatFrom, () => arched);
    const high = (x, y) => (overGuard(x, y) && !draped ? guardLift + guardRise(y) : archAt(x, y));
    lift(moatFrom, moatOnGuard, archAt);
    lift(moatOnGuard, onGuardFrom, high);
    lift(onGuardFrom, screwsTo, (x, y) => arched + (guardScrews.some(([sx, sy]) => Math.hypot(x - sx, y - sy) < 0.004) ? guardRise(y) : 0));
    lift(screwsTo, switchesFrom, high);
    switchSpans.forEach(([from, by], i) => lift(from, switchSpans[i + 1]?.[0] ?? switchesTo, by));
    lift(switchesTo, hardwareFrom, high);
    // 駒から下（弦を留める側）は、胴の中央の面に沿って下ろす。縁の近くで弦留めが宙に浮かないように
    lift(hardwareFrom, neckFrom, (x, y, z) => (y < tailTop || z - front < 0.003 ? archAt(y < tailTop && z - front >= 0.003 ? 0 : x, y) : arched));
    // ネックとヘッドと弦。胴の中の裏側は動かさず、ヒールの下に段を作らない
    b.shift(neckFrom, (y, z) => -along(y) * Math.max(Math.max(0, Math.min(1, (z + rim) / rim)), smooth((y - topY) / 0.05)), backFrom);
  }
  b.part('guard');
  if (floating) guardBracket(b, { area: guardArea, poly, wall: flare, under: (y) => front - 0.0015 + guardLift + guardRise(y), rim, metal, line: guard === 1 && c?.bracket?.map(([x, y]) => [x * u, -y * u]) });
  // レスポールと ES-335 は、胴の下半分を表へ緩やかに厚くする。部品と弦も一緒に持ち上げる（裏は動かさない）
  if (thickBottom) {
    const band = rim - 17 * MM; // 側面はここまでで伸ばす。横のジャックの穴と板は、形を変えずに動かす
    b.refine(raiseStart - raiseLength, raiseStart, 0.022);
    b.shift(0, (y, z) => -raise(y) * Math.max(0, Math.min(1, (z + rim) / (rim - band))));
  }
  b.part('bridge');
  drawTail?.();
  b.part('string');
  // 胴を持ち上げた後で、ナットから駒、駒から弦を留める所まで張る（途中で曲がらない）
  const lines3d = []; // 弦ごとの、駒とナットの位置（instrument_strings.js）
  strung?.gauges.forEach((wide, i) => {
    const side = i - (strings - 1) / 2;
    const [y0, z0] = paths[i][0];
    // 駒の上は、弦の下の面をそろえる。太い弦ほど中心が高い
    const tail = paths[i].map(([y, z, seated]) => [y, seated ? z + wide / 2 - 0.001 : strung.lifted(front + z + wide / 2 - 0.001, side * spacing) - front + raise(y) + along(y)]); // seated = 面に載せた弦留めの上。高さはそのまま
    const low = [y0, strung.lifted(front + z0 + wide / 2 - 0.001, side * spacing) - front + raise(y0) + along(y0)];
    const nut = [top, strung.nutLows[i] + wide / 2 + arched]; // アーチトップはネックごと持ち上げた分を足す
    lines3d.push({ low: [xs[i] + (real ? side * fan * Math.min(1, (top - low[0]) / span) : 0), low[0], front + low[1] + wide / 2], nut: [xs[i], nut[0], front + nut[1] + wide / 2] });
    const len = Math.hypot(nut[0] - low[0], nut[1] - low[1]);
    const g = new THREE.CylinderGeometry(wide / 2, wide / 2, len, 10, 1, true).scale(real ? 1 / 0.6 : 1, 1, 1).rotateX(Math.atan2(nut[1] - low[1], nut[0] - low[0])).translate(xs[i], (low[0] + nut[0]) / 2, front + (low[1] + nut[1]) / 2);
    if (real) { // 下の端だけ外へ寄せる
      const at = g.attributes.position;
      for (let v = 0; v < at.count; v++) at.setX(v, xs[i] + (at.getX(v) - xs[i]) * 0.6 + side * fan * Math.min(1, (top - at.getY(v)) / span));
    }
    lines3d[i].from = b.size();
    b.add(g, skinOf(i).hex, { finish: skinOf(i).finish });
    strandTail(b, side * spacing, tail, front, wide, wide, true, skinOf(i));
    if (twist) bigsbyTwist(b, side * spacing, tail.at(-10), tail.at(-4), front, wide, skinOf(i)); // より合わせた所も弦の一部。アームで一緒に回る
    lines3d[i].to = b.size();
    if (plateThrough || throughHoles(tailKind)) { // 裏通し。穴に入った先は胴をまっすぐ抜けて、裏の金具の玉で留まる（透視で見える）
      const [y, z] = tail.at(-1), from = front + z, to = -rim - (shaped ? BACK_LAYER : 0) - FLOOR * spacing / 10.4; // 穴の底まで
      b.add(new THREE.CylinderGeometry(wide / 2, wide / 2, from - to, 6, 1, true).rotateX(PI / 2).translate(side * spacing, y, (from + to) / 2), skinOf(i).hex, { finish: skinOf(i).finish });
      const roof = front + z - 0.001; // 胴を抜ける穴。弦より少し大きい（透視で見える）
      for (const h of [to, roof - 0.0005]) b.add(new THREE.TorusGeometry(wide / 2 + 0.0005, 0.00012, 4, 10).translate(side * spacing, y, h), '#3a2a1c'); // 穴の両端の口。筒は描かず、中の弦を隠さない
    }
  });
  if (bass && strung && real) {
    const stringTop = (y) => front + lerp(strung.saddleLow, strung.nutLow, (y - bridge) / (top - bridge)) + strung.wide; // 一番太い弦の上の面
    const slot = c ? (c.puSlots || BASS_SLOTS[p.baShape] || [[0]])[0] : null; // フロントのピックアップの位置
    const onTop = (x, y) => front + (overGuard(x, y) ? 0.0118 - GUARD_DROP : 0.0008);
    if (p.baRest && slot && !body.curves.fingerRest) { // 高い弦の外側。下の端はフェンスの上の縁より上
      const middle = typeof slot === 'number' ? -slot * u : -(Math.min(...slot.map((n) => c.pickups[n][1])) + 13.5 * (u ? 0.00074 / u : 1)) * u;
      const [w, h, x, low] = [12 * MM, 60 * MM, (REST_OUT[p.baShape] || 54) * MM, middle + (28 - (REST_DOWN[p.baShape] || 0)) * MM];
      b.part('guard');
      fingerRest(b, x - w / 2, -(low + h), w, h, Math.max(...[0.05, 0.5, 0.95].map((q) => onTop(x, low + h * q))), metal, true);
    }
    if (p.baFence && Array.isArray(slot)) { // フロントのピックアップと弦をまたぐ。足はピックガードか胴の面に載る
      const rects = slot.map((n) => c.pickups[n]);
      const [l, r] = [Math.min(...rects.map((q) => q[0])) * u, Math.max(...rects.map((q) => q[0] + q[2])) * u];
      const [hi, lo] = [-Math.min(...rects.map((q) => q[1])) * u, -Math.max(...rects.map((q) => q[1] + q[3])) * u];
      const [x, y] = [(l + r) / 2, (hi + lo) / 2];
      const w = Math.max(106 * MM, r - l + 15 * MM);
      const foot = [-1, 1].map((side) => onTop(x + side * (w / 2 + 7 * MM), y));
      b.part('pickup');
      pickupFence(b, { x, y, w, h: Math.max(47.6 * MM, hi - lo + 9 * MM), foot, top: stringTop(hi) + 0.0065, mm: MM, metal, detail });
    }
    if (p.baWrap) {
      const [y, long] = [top - 1.5 * MM, 25 * MM]; // ナットの真上
      const seam = front + 0.015 - BOARD_DEEP - sink;
      // ヘッドへ向かって厚くなる裏に沿わせる。帯の下の端と上の端で、ネックの一番低い所を測る
      const deep = [0, 0];
      const ends = [[y - long / 2 - 8 * MM, y - long / 2 + 4 * MM], [y + long / 2 - 11 * MM, y + long / 2 + 1 * MM]];
      b.shift(neckFrom, (vy, vz, vx) => {
        if (Math.abs(vx) < width / 2) ends.forEach(([from, to], k) => { if (vy > from && vy < to) deep[k] = Math.max(deep[k], seam - vz); });
        return 0;
      });
      b.part('string');
      fretWrap(b, { y, long, wide: neckAt(y), nut: top, seam, top: stringTop(top), back: [deep[0], Math.max(...deep)].map((d) => d + 0.0008), mm: MM, detail });
    }
  }
  if (shortAt) b.shift(shortAt[0], (y, z, x) => (y < shortAt[2] ? Math.min(0, z - height(x, y) - 0.2 * MM) : 0), shortAt[1]); // 木の端が穴の中に見えないように、胴の表まで薄くする
  let bolts = [];
  let postHoles = []; // ピックガードに開いている、ブリッジの柱の穴
  let pickupHoles = []; // 板に開いている、ピックアップの穴
  const inside = p.making && p.real && detail > 2 ? makeInside() : null;
  /**
   * 接着するネックの、胴の穴に差し込む所。塗らない四角い木で、幅は指板より狭い（レスポール用のネックの表記 幅38mm、外した1952年の実物の写真）。
   * 胴より上に出る所だけは、ネックと同じ幅と色のまま残す
   */
  function tenon({ half, foot, end, level }, surf, lip) {
    b.shift(plug[0], (y, z, x) => Math.min(0, z - surf(x, y) + 0.5 * MM), plug[1]);
    const board = top - span * (fretAt(real.frets) + pastOf(real));
    const fit = 0.3 * MM; // 穴との隙間
    const raw = neckKind === MAHOGANY_KIND ? '#b5825a' : '#dcbf93';
    const under = (y) => front + arched + 0.015 - sink - (lp ? LP_BOARD_DEEP : BOARD_DEEP) - neckSlope * Math.max(0, y - pivot) - 0.2 * MM; // 指板の裏。これより上へは出さない
    const block = (from, to, high) => to > from && b.add(new THREE.BoxGeometry(half * 2 - fit * 2, to - from, high - level - fit).translate(0, (from + to) / 2, (high + level + fit) / 2), raw, { finish: skins && neckKind ? woodSkin('wood', 0, neckKind, 1) : 'wood' });
    const before = b.part('neck');
    const cut = Math.max(foot + fit, Math.min(board, end - fit)); // 指板の端
    const edge = Math.max(foot + fit, Math.min(cut, lip));
    block(cut, end - fit, Math.min(under(end), Math.max(...[0, 0.25, 0.5, 0.75, 1].map((t) => surf(0, lerp(cut, end - fit, t)))))); // 胴の表が丸い形でも、上の木と隙間を作らない
    block(edge, cut, surf(0, cut) - 0.2 * MM);
    block(foot + fit, edge, surf(0, edge) - (ROUTE_DEEP - 0.8) * MM); // ピックアップの穴の中は、底の近くまで掘られている
    b.part(before);
  }
  /** ジャックの場所と、抜く向き。無い形は null */
  function socketAt(surf) {
    return well ? { ring: well.seat, at: V(...centreOfRing(well.hole), surf(...centreOfRing(well.hole)) - 0.012), way: V(0, 0, 1) }
    : side || plated ? { at: (side || plated).centre, way: (side || plated).out, bored: true } : jack ? { at: V(jack[0], jack[1], surf(jack[0], jack[1])), way: V(0, 0, 1) } : null;
  }
  /** 組み立てモードで見せる、胴の中の穴と電装 */
  function makeInside() {
    const surf = (x, y) => height(x, y) + raise(y);
    const listed = moats.filter((v) => v.w > 0.025);
    const pickupAt = [...puList.map(([, y, x = 0, w, h, turn = 0]) => ({ x, y, w: w || 0.09, h: h || 0.035, turn })), ...puNew.map((v) => ({ x: v.x || 0, y: v.y, w: 0.09, h: 0.035 }))];
    const rest = pickupAt.filter((v) => !listed.some((q) => Math.hypot(q.x - v.x, q.y - v.y) < 0.012)); // 溝を描かない種類
    pickupHoles = [...listed, ...rest.map((v) => ({ ...v, r: 0.004 }))].map((v) => roundRect(v.x, v.y, v.w - 1.4 * MM, v.h - 1.4 * MM, Math.max(0.001, v.r - 0.7 * MM), v.turn || 0));
    const heel = heelHalf ? heelOf(poly, pre, heelHalf, body.curves) : null;
    bolts = boltSpots({ pre, shapeIndex: p[`${pre}Shape`], poly, neckHalf: heelHalf ?? (real ? real.neck[1] * unit : width) / 2, body });
    const place = socketAt(surf);
    const post = 37 * MM;
    const tail = body.tail?.w && !p.gtArm ? body.tail.y : null; // 柱で留める弦留め
    const seat = bass || p.gtShape === FaceParts.ACOUSTIC ? null
      : ['trem', 'prs', 'floyd'].includes(hw) ? { kind: 'trem', top: bridge + tremoloOf(hw, p).front * MM, pivot: bridge + tremoloOf(hw, p).pivot * MM, block: hw === 'floyd' ? 29 : 19 }
        : hw === 'tele' || hw === 'hard' ? { kind: 'tele' }
          : hw === 'mustang' ? { kind: 'slots', posts: [[-post, bridge], [post, bridge]], wide: 4.5 }
          : hw === 'offset' ? { kind: p.gtShape === 3 ? 'vibrato' : null, posts: [-1, 1].map((side) => [side * post * OFFSET_FIT, bridge]), wide: 4.5 }
            : hw === 'tom' || hw === 'bar' ? { posts: [[-post, bridge], [post, bridge], ...(tail === null ? [] : [[-41 * MM, tail], [41 * MM, tail]])] }
              : ['wrap', 'prsWrap', 'barWrap'].includes(hw) ? { posts: [[-41 * MM, bridge], [41 * MM, bridge]] } : null;
    const foot = real ? top - span * (fretAt(real.frets) + pastOf(real)) - 0.0015 : base; // 指板の胴の側の端
    const level = front + arched + 0.015 - BOARD_DEEP - HEEL_DEEP;
    if (!floating && guardArea.length > 2) postHoles = (seat?.posts || []).filter(([x, y]) => underLine(guardArea, x, y)).map(([x, y]) => { const r = ((seat.wide || 5.5) + 1) * MM; return roundRect(x, y, r * 2, r * 2, r, 0, 8); });
    /** 胴の上の端の高さ */
    const brink = (x) => spans(poly, 0, x).filter((y) => y < top).at(-1);
    const direct = !heel && bolts.length > 0 && real; // 板を使わずボルトで直に留める（TRBX）。胴の端は斜め
    const directHalf = direct && lerp(real.neck[1], real.neck[0], (brink(0) - foot) / (top - foot)) * unit / 2;
    const socket = heel ? { half: heelHalf + 0.0003, foot: foot + overhang, end: heel.end, level, bolted: true }
      : direct ? { half: directHalf + 0.0003, foot, end: brink(0), level, bolted: true }
      : { half: (real ? real.neck[1] * unit : width) * 0.36, foot: Math.min(base, joint || topY) - 0.03, end: Math.max(...[-0.015, 0, 0.015].flatMap((x) => spans(poly, 0, x).slice(-1))), level: surf(0, base) - 22 * MM };
    // 接着の形は、差し込みがピックアップの穴まで届く。薄い壁になる所は残さない（レスポール1954年など実物3本の写真）
    const dug = [...listed, ...rest], lip = dug.length ? Math.max(...dug.map((v) => v.y + v.h / 2)) + 0.7 * MM : -Infinity; // 実際に掘る穴の縁
    if (!socket.bolted) {
      const under = Math.min(...dug.filter((v) => v.y + v.h / 2 > lip - 10 * MM).map((v) => v.y - v.h / 2));
      socket.foot = Math.max(glueFoot(socket.foot, lip), under + 4 * MM); // 穴の向こう側までは出さない
      if (socket.foot < lip) socket.lip = lip;
    }
    if (!socket.bolted && plug) tenon({ ...socket, end: Math.min(socket.end, ...[-1, 1].map((s) => brink(s * socket.half) ?? socket.end)) }, surf, lip); // 付け根が斜めの形で、角が胴の外へ出ないように
    return drawInside(b, {
      bolts, flow: Boolean(p.flow), gaps: holes,
      pre, shape: p[`${pre}Shape`], poly, surf, back: -rim - (shaped ? BACK_LAYER : 0), bridge, detail, lids, jack: place,
      wood: p.bareWood || '#c99a62',
      pickups: [...listed, ...rest.map((v) => ({ ...v, r: 0.004 }))],
      ears: moats.filter((v) => v.w <= 0.025).map((v) => ({ x: v.x, y: v.y, r: v.w / 2 + 0.0007 })),
      mount: seat, ground: SPRINGS[pre].includes(p[`${pre}Shape`]) ? clawGround(body, -rim - (shaped ? BACK_LAYER : 0)) : null,
      humbucker: listed.some((v) => v.h > 0.03) || rest.length > 0,
      controls: controls.map((v) => ({ ...v, z: v.z + v.lift() + raise(v.y) })),
      covers: [guardArea, ...plateAreas].filter((v) => v.length > 2),
      pocket: { outer: backEdge.side, ...socket },
      hollow: bass ? null : INSIDES[p.gtShape] || null,
    });
  }
  const m = meshOf(b);
  if (inside) { // ネックの差し込み口は、胴の面を切り取る
    const { names, owner } = m.geometry.userData.parts;
    const { plan, ...bolted } = inside.pocket;
    inside.pocket = { ...bolted, ...cutPocket(m.geometry, (i) => names[owner[i]] === 'body', plan) };
  }
  if (inside && own && !c?.headless) {
    const holed = neckHoles({ geometry: m.geometry, posts, oneSide: own.oneSide, bass, k: width / own.nut[2], rod: own.rod || own.rodHole, top, bolts });
    if (holed) inside.head = holed;
  }
  const scale = bass ? BASS_SCALE : 1;
  const surfaceAt = (x, y) => height(x, y) + raise(y);
  const inlet = well ? well.plug(surfaceAt) : socketAt(surfaceAt); // 舟形の差し込み口は、穴の真ん中でなく、壁の口に刺す
  m.userData.jack = inlet && { at: [inlet.at.x * scale, inlet.at.y * scale, inlet.at.z], way: inlet.way.toArray() }; // シールドを刺す所
  if (inside && bass) for (const set of Object.values(inside)) for (const g of Object.values(set)) g.scale(scale, scale, 1);
  if (bass) m.geometry.scale(scale, scale, 1);
  m.userData.knobs = knobRanges.map(({ x, y, from, to, tilt: [sx, sy] }) => { // r = 見た目の半径、z = 上の面、tilt = 面の傾き
    const { position } = m.geometry.attributes, at = { x: x * scale, y: y * scale, z: -Infinity, r: 0, from, to, tilt: [sx / scale, (sy + (raise(y + MM) - raise(y - MM)) / 2 / MM) / scale], lenses: (b.lenses || []).filter(([a]) => a >= from && a < to) };
    for (let i = from; i < to; i++) { at.z = Math.max(at.z, position.getZ(i)); at.r = Math.max(at.r, Math.hypot(position.getX(i) - at.x, position.getY(i) - at.y)); }
    return at;
  });
  m.userData.rollers = rollers.map(({ from, to, r }) => { // ネックに近い順。x・y・z = 見えている縁の中心
    const box = new THREE.Box3(), v = new THREE.Vector3(), { position } = m.geometry.attributes;
    for (let i = from; i < to; i++) box.expandByPoint(v.fromBufferAttribute(position, i));
    const mid = box.getCenter(new THREE.Vector3());
    return { x: mid.x, y: mid.y, z: box.max.z, r, from, to };
  }).sort((a, b) => b.y - a.y);
  m.userData.levers = levers3d.map(({ x, y, from, to, ...rest }) => { // low・high = 動く部分の下の端と上の端
    const { position } = m.geometry.attributes, at = { ...rest, x: x * scale, y: y * scale, low: Infinity, high: -Infinity, from, to };
    for (let i = from; i < to; i++) { at.low = Math.min(at.low, position.getZ(i)); at.high = Math.max(at.high, position.getZ(i)); }
    return at;
  });
  m.userData.arm = b.hinge && b.moves.some((v) => v.role === 'arm') ? armOf(m.geometry.attributes.position, b, lines3d, nutPick?.lock ? null : posts, own?.oneSide) : null;
  m.userData.strings = lines3d.map(({ low, nut }) => ({ low: [low[0] * scale, low[1] * scale, low[2]], nut: [nut[0] * scale, nut[1] * scale, nut[2]] }));
  // 楽器シミュレーターの見本が寄って写す所（高さだけ）。neck は7フレットの印の所、pickups はネック側から
  const bassSlots = bass && c && (c.puSlots || BASS_SLOTS[p.baShape]);
  const slotY = bassSlots ? bassSlots.map((s) => (typeof s === 'number' ? -s * u : -(c.pickups[s[0]][1] + c.pickups[s[0]][3] / 2) * u))
    : !bass && c ? pickupSlots(c.pickups, (r) => r[1]).map((r) => r && -(r[1] + r[3] / 2) * u) : [];
  // 胴の横の一番張り出した所の縁（バインディングの見本）
  const widest = poly.reduce((best, v) => (v[0] > best[0] ? v : best));
  const knobSpot = knobs.length ? knobs.reduce((best, k) => (k[1] > best[1] ? k : best)) : null; // いちばんネックに近いノブ
  const pegRow = own?.pegs;
  const pegSpot = pegRow && !isHeadless(p.gtShape) ? { x: 0, y: top - pegRow.reduce((sum, q) => sum + q[1], 0) / pegRow.length * width / own.nut[2] * (own.headScaleY || 1) } : null;
  const spotAt = (spot) => (spot ? { x: spot.x * scale, y: spot.y * scale } : null);
  const spots = { pin: { x: pinX * scale, y: pinY * scale }, nut: { x: 0, y: top * scale }, plate: { x: 0, y: (base + 0.034) * scale }, knob: spotAt(knobSpot && { x: knobSpot[0], y: knobSpot[1] }), tip: spotAt(tipSpot), peg: spotAt(pegSpot), edge: { x: (widest[0] - 0.006) * scale, y: widest[1] * scale }, bridge: bridge * scale, head: (top + 0.11) * scale, neck: (top - (real ? span : length / fretAt(body.curves?.frets || 22)) * fretAt(6.5)) * scale, body: (lowest[1] + base) / 2 * scale,
    pickups: slotY.map((y, i) => (places?.[i]?.y ?? y ?? (slotY[0] + slotY.at(-1)) / 2) * scale) };
  // 楽器シミュレーターの「パーツ」の欄が使う。付けられるペグの番号と、それぞれの標準の色。knob と tip は、部品の無い形では null
  const firstTip = p.real && tipSpot ? (c.toggles?.[0] || c.toggle || { color: c.tips?.[0][2] }) : null;
  const choices = {
    bridges: bass && p.real ? bassBridgesFor(c) : [],
    nuts: own && p.real ? nutsFor(p, pre, c) : [],
    plates: p.real ? platesFor(p, pre, c) : [],
    pegs: pegSpot && own.tuner ? pegsFor(pre, own) : [],
    button: own?.tuner?.color || plain,
    knob: knobSpot && (c?.knobClear ? '#141212' : c?.knurl && !c.knobKind ? plain : c?.knobKind?.hex || c?.knobColor || plain),
    paintKnob: owns.some((own) => paintsKnob(own, pre, c)),
    knobLooks: owns.map((own) => ({ paint: paintsKnob(own, pre, c), metal: metalKnob(own, pre, c) })), // 場所ごと
    metalKnob: owns.some((own) => metalKnob(own, pre, c)),
    screws: [...b.screws?.used || []],
    tips: p.real && tipSpot && c.toggles ? c.toggles.map(({ at: [x, y] }) => spotAt({ x: x * u, y: -y * u })) : [], // 2本以上ある形の、スイッチの場所
    tip: firstTip && (firstTip.tip === 'metal' ? plain : firstTip.color || plain),
    metals: [...b.metals],
  };
  let carry; // 板が無い、つまみが胴に付く形は undefined
  if (inside) { // 楽器工房で、胴に載せる前に電装を組む板（ピックガードとコントロールプレート）
    const rings = [guardArea, ...plateAreas].filter((v) => v.length > 2);
    const on = (list, v) => list.some((ring) => underLine(ring, v.x, v.y));
    if (controls.length && controls.every((v) => on(rings, v))) {
      const size = bass ? scale : 1;
      const round = (v, r) => roundRect(v.x, v.y, r * 2 * MM, r * 2 * MM, r * MM, 0, 6);
      const socket = !(side || plated || well) && jack && { x: jack[0], y: jack[1] };
      const bored = [...controls.filter((v) => BORES[v.kind]).map((v) => round(v, BORES[v.kind])), ...(socket && on(rings, socket) ? [round(socket, 4.7)] : []),
        ...controls.filter((v) => v.kind === 'slide').map((v) => roundRect(v.x, v.y, ...SLIDE_HOLE.map((v) => v * MM), 0, 3)),
        ...[...(c.plates ? [...c.slides, ...c.rollers] : []), ...slots].map(([x, y, w, h]) => roundRect((x + w / 2) * u, -(y + h / 2) * u, w * u * 0.86, h * u * 0.86, 0.6 * MM, 0, 3))];
      const guarded = guardArea.length > 2 && controls.every((v) => on([guardArea], v));
      const sized = (list) => list.map((ring) => ring.map(([x, y]) => [x * size, y * size]));
      carry = {
        rings: sized(rings), holes: sized([...pickupHoles, ...bored]),
        pickups: guardArea.length > 2 && (PICKUPS_ON_GUARD[pre].includes(p[`${pre}Shape`]) || pre === 'gt' && p.gtShape === 1 && guarded), // テレキャスターは、つまみも同じ板に付く型だけ
      };
    }
  }
  m.userData = { inside, solid, carry, postHoles, choices, jack: m.userData.jack, knobs: m.userData.knobs, rollers: m.userData.rollers, levers: m.userData.levers, arm: m.userData.arm, strings: m.userData.strings, grip: (top - length * 0.42) * scale, strum: bridge + 0.065, front: front + 0.024, back: depth / 2 + thick, spots };
  return m;
}
/**
 * アームの動く所（instrument_arm.js）。sway = 弦と一緒に揺れるブリッジの支点と割合。{ kind, y・z = 傾く軸, pin = アームの軸が通る点 [x, y, z]（z は省ける）, tilt = その軸のエンド側への傾き, spans = 動く頂点, strings = 弦ごとの頂点と、ナットから巻く所までの長さ peg }
 * lines = lines3d、posts = 糸巻きの軸（ナットで弦を締める形は null）
 */
function armOf(position, b, lines, posts, oneSide) {
  const { hinge, moves } = b, first = moves.find((v) => v.role !== 'sway'), raised = position.getZ(first.at) - first.z; // 胴の丸みに合わせて持ち上げた分
  const near = (a, c) => a[1] - c[1], inLine = posts && (oneSide || [...posts].sort(near).every(([x], i, list) => !i || x > list[i - 1][0])); // 片側に並ぶヘッド
  const order = posts && (inLine ? [...posts].sort(near) : [...posts.filter(([x]) => x < 0).sort(near), ...posts.filter(([x]) => x >= 0).sort(near).reverse()]); // 低い弦から
  const [px, py, pz = hinge.z] = hinge.pin;
  const tails = hinge.anchor ? lines.map(({ from, to, low, nut }) => ({ role: 'rope', from, to, low: [low[0], ...hinge.anchor], mid: low, nut })) : []; // 弦留めだけが動く形の弦。mid = ブリッジの上
  const pegs = lines.map(({ nut }, i) => (order?.[i] ? Math.hypot(order[i][0] - nut[0], order[i][1] - nut[1]) : 0));
  // 弦はサドルの上を滑らないので、弦留めからブリッジまでの長さと、残りの長さで動きを分け合う。turn = 弦留めが 1rad 傾いたときの、ブリッジの傾き
  const sway = b.sway && hinge.anchor && (() => {
    const { low, nut } = lines[0], long = nut[1] - low[1] + pegs.reduce((sum, v) => sum + v, 0) / pegs.length;
    return { ...b.sway, turn: (hinge.anchor[1] - hinge.z) * long / (long + low[1] - hinge.anchor[0]) / (low[2] - b.sway.z) };
  })();
  return { ...hinge, sway, pin: [px, py, pz + raised], tilt: hinge.tilt || 0, z: hinge.z + raised, spans: [...moves.map(({ role, from, to, low, nut }) => ({ role, from, to, low, nut })), ...tails], strings: lines.map(({ from, to }, i) => ({ from, to, peg: pegs[i] })) };
}
/** 選んだ形とピックガードに、描けるネジがあるか */
export const hasScrews = (p, bass = false) => screwsOf(p, bass).length > 0 || (!bass && (
  [p.gtPuF, p.gtPuC, p.gtPuR].some((v) => v > 1) || (GUITARS[p.gtShape].curves?.pickups || []).some((r) => ['ring', 'ringd', 'bare'].includes(r[5]))));
/** ヘッドの無い形か */
export const isHeadless = (shape) => FaceParts.HEADLESS_GT.includes(shape);
/** 板に開いている、部品を通す丸い穴の半径（mm）。ここに無いレバーの細長い穴は、板の絵にある */
const BORES = { pot: 4.7, toggle: 6, mini: 3.2 };

/** f字孔の絵がある形の番号（tests/face_model.test.mjs が FaceParts.F_HOLES と比べる）。pre = 'gt' | 'ba' */
export const fHoleShapes = (pre) => (pre === 'ba' ? BASSES : GUITARS).flatMap((body, i) => (body.curves?.fHoles ? [i] : []));
export const createGuitar = (p, detail) => stringed(p, false, detail);
export const createBass = (p, detail) => stringed(p, true, detail);
