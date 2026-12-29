// LONGSHOT — procedural side-profile rifle illustration (SVG).
// Geometry is driven by the actual build: barrel length, action, chassis,
// muzzle device, bipod, finish, optic and caliber all visibly change the art.
import { CALIBERS, CHASSIS, MUZZLES, BIPODS, OPTICS, FINISHES, ACTIONS } from './data.js';

const find = (arr, id) => arr.find((x) => x.id === id) || arr[0];

export function rifleSVG(cfg, opts = {}) {
  const p = opts.id || 'r';
  const cal = find(CALIBERS, cfg.caliberId);
  const chassis = find(CHASSIS, cfg.chassis);
  const muzzle = find(MUZZLES, cfg.muzzle);
  const bipod = find(BIPODS, cfg.bipod);
  const optic = find(OPTICS, cfg.optic);
  const action = find(ACTIONS, cfg.action);
  let finish = find(FINISHES, cfg.finish);
  if (chassis.wood) finish = find(FINISHES, 'walnut');
  else if (finish.id === 'walnut') finish = find(FINISHES, 'od');

  const barrelLen = Number(cfg.barrel) || cal.barrel.default;
  const boreY = 148;
  const muzzleX = Math.round(552 - barrelLen * 13.6);
  const muzzleLen = Math.round(muzzle.len * 10);
  const deviceX = muzzleX - muzzleLen;
  const bipodAttach = Math.max(muzzleX + 92, 326);
  const wood = !!chassis.wood;
  const camo = !!finish.camo;
  const woodColor = finish.id === 'walnut' || wood ? (cfg.finish === 'walnut' || wood ? '#6f4528' : finish.main) : finish.main;
  const main = chassis.wood ? '#6b4226' : finish.main;
  const dark = chassis.wood ? '#3a2314' : finish.dark;
  const accent = finish.accent || '#ff7a2f';
  const metalId = `${p}metal`, darkMetalId = `${p}dm`, stockId = `${p}stock`, woodId = `${p}wood`, accentId = `${p}acc`, shadowId = `${p}sh`, scopeId = `${p}scope`, glassId = `${p}glass`;

  const minX = Math.min(deviceX - 28, 10);
  const viewBox = `${minX} 20 ${1012 - minX} 286`;

  // ------------------------------------------------------------------ defs
  const defs = `
  <defs>
    <linearGradient id="${metalId}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#d7dcde"/><stop offset=".22" stop-color="#a4acb0"/>
      <stop offset=".5" stop-color="#5d666b"/><stop offset=".72" stop-color="#858d91"/>
      <stop offset="1" stop-color="#33393d"/>
    </linearGradient>
    <linearGradient id="${darkMetalId}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#6b7378"/><stop offset=".32" stop-color="#3b4145"/>
      <stop offset=".7" stop-color="#22262a"/><stop offset="1" stop-color="#121517"/>
    </linearGradient>
    <linearGradient id="${stockId}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${lighten(main, 24)}"/><stop offset=".28" stop-color="${main}"/>
      <stop offset=".72" stop-color="${darken(main, 8)}"/><stop offset="1" stop-color="${darken(main, 26)}"/>
    </linearGradient>
    <linearGradient id="${woodId}" x1="0" y1="0" x2="0.12" y2="1">
      <stop offset="0" stop-color="#9a6639"/><stop offset=".3" stop-color="#7c4e2b"/>
      <stop offset=".7" stop-color="#5d381d"/><stop offset="1" stop-color="#3b2211"/>
    </linearGradient>
    <linearGradient id="${accentId}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${lighten(accent, 22)}"/><stop offset="1" stop-color="${darken(accent, 12)}"/>
    </linearGradient>
    <linearGradient id="${scopeId}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#4e585e"/><stop offset=".24" stop-color="#252c31"/>
      <stop offset=".52" stop-color="#12171a"/><stop offset=".8" stop-color="#2c3439"/>
      <stop offset="1" stop-color="#0b0e10"/>
    </linearGradient>
    <linearGradient id="${glassId}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#b9dcff"/><stop offset=".4" stop-color="#385b7a"/>
      <stop offset="1" stop-color="#0c1822"/>
    </linearGradient>
    <radialGradient id="${shadowId}" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="rgba(0,0,0,.56)"/><stop offset=".65" stop-color="rgba(0,0,0,.26)"/>
      <stop offset="1" stop-color="rgba(0,0,0,0)"/>
    </radialGradient>
  </defs>`;

  // --------------------------------------------------------------- chassis
  let stock = '', cutouts = '';
  let cheek = '';
  if (chassis.id === 'carbon') {
    stock = `M 704 124 L 804 124 Q 820 104 852 104 L 914 104 Q 932 108 938 128 L 960 130 Q 980 132 982 152 L 982 222 Q 980 242 958 248 L 900 248 Q 880 240 862 222 L 836 206 L 816 202 L 800 258 Q 794 270 776 270 L 756 262 Q 744 254 748 240 L 764 196 L 724 190 L 704 180 Z
      M 786 145 L 886 145 Q 920 148 924 172 L 888 194 L 838 196 L 792 178 Z
      M 812 150 L 860 150 L 840 166 L 800 166 Z`;
    cheek = `<path d="M 826 106 Q 868 94 916 98 L 930 108 L 924 122 L 842 124 Z" fill="url(#${stockId})"/>
      <path d="M 842 124 L 852 124 L 850 134 L 840 134 Z M 900 122 L 910 122 L 912 132 L 902 132 Z" fill="#171b1d"/>`;
  } else if (chassis.id === 'alloy') {
    stock = `M 704 124 L 800 124 L 824 110 L 920 110 L 934 128 L 962 128 Q 982 132 982 152 L 982 226 Q 980 246 960 252 L 910 252 L 862 224 L 834 208 L 814 202 L 798 258 L 742 262 L 742 242 L 766 194 L 720 186 L 702 176 Z
      M 790 146 L 884 146 L 912 162 L 906 188 L 858 198 L 804 186 Z
      M 802 152 L 856 152 L 876 162 L 874 170 L 812 170 Z`;
    cheek = `<path d="M 820 114 L 922 114 L 928 124 L 818 124 Z" fill="#202528"/>
      <path d="M 896 108 L 918 108 L 922 116 L 896 116 Z M 902 124 L 916 124 L 918 134 L 902 134 Z" fill="${accent}" opacity=".85"/>`;
  } else if (chassis.id === 'magnesium') {
    stock = `M 704 122 L 792 122 L 802 106 L 936 106 L 942 128 L 966 128 Q 984 132 984 152 L 984 240 Q 978 258 954 260 L 884 260 L 860 240 L 840 224 L 820 240 L 800 262 L 740 262 L 738 238 L 754 184 L 706 178 Z
      M 872 172 L 954 172 Q 962 172 962 180 L 962 188 Q 962 196 954 196 L 872 196 Q 864 196 864 188 L 864 180 Q 864 172 872 172 Z
      M 876 210 L 944 210 Q 952 210 952 218 L 952 222 Q 952 230 944 230 L 876 230 Q 868 230 868 222 L 868 218 Q 868 210 876 210 Z`;
    cheek = `<path d="M 812 108 L 924 96 L 940 104 L 936 116 L 820 120 Z" fill="url(#${stockId})"/>
      <path d="M 820 120 L 832 120 L 830 132 L 818 132 Z M 908 114 L 920 114 L 924 126 L 912 126 Z" fill="url(#${metalId})"/>`;
  } else {
    stock = `M 704 124 Q 744 120 790 126 Q 826 106 868 108 Q 908 110 936 128 Q 968 130 974 150 Q 986 182 978 216 Q 972 248 948 260 Q 908 268 868 250 Q 834 236 812 216 Q 794 206 784 222 Q 776 262 750 266 Q 724 266 720 240 Q 724 214 748 194 L 714 186 Z`;
    cheek = `<path d="M 834 110 Q 876 100 924 114 Q 912 124 838 122 Z" fill="#4d2e18" opacity=".7"/>`;
  }

  // fore-end (separate piece mated to the action)
  let fore = '';
  if (chassis.id === 'carbon') {
    fore = `M 554 158 L 550 188 L 500 188 L 470 176 L 402 176 L 372 188 L 310 188 Q 294 184 296 172 L 304 164 L 374 164 L 404 158 Z
      M 318 172 L 350 172 L 342 182 L 312 182 Z M 420 166 L 452 166 L 444 174 L 410 174 Z M 486 168 L 534 168 L 518 182 L 484 182 Z`;
  } else if (chassis.id === 'alloy') {
    fore = `M 554 156 L 552 190 L 498 190 L 468 178 L 398 178 L 368 190 L 314 190 Q 298 186 300 172 L 308 162 L 372 162 L 400 156 Z
      M 322 168 L 354 168 L 354 180 L 322 180 Z M 372 168 L 398 168 L 398 180 L 372 180 Z M 482 166 L 534 166 L 534 182 L 466 182 Z`;
  } else if (chassis.id === 'magnesium') {
    fore = `M 556 152 L 560 186 L 548 202 L 470 202 L 452 184 L 330 184 L 322 198 L 294 194 L 290 172 L 302 156 L 554 150 Z
      M 326 166 L 454 166 L 444 176 L 316 176 Z M 470 162 L 542 162 L 536 176 L 466 176 Z`;
  } else {
    fore = `M 554 150 Q 462 146 336 154 Q 300 158 292 174 Q 298 194 332 196 L 532 196 Q 558 190 554 150 Z`;
  }

  const woodGrain = wood ? `
    <g fill="none" stroke="rgba(30,15,6,.34)" stroke-width="1.3" opacity=".7">
      <path d="M 760 154 Q 840 134 932 142"/><path d="M 780 172 Q 860 150 950 160"/>
      <path d="M 800 192 Q 880 176 934 196"/><path d="M 752 232 Q 772 218 786 214"/>
      <path d="M 360 176 Q 420 164 500 168"/><path d="M 330 188 Q 410 180 520 186"/>
    </g>
    <g fill="none" stroke="rgba(255,214,160,.14)" stroke-width="1">
      <path d="M 764 158 Q 848 138 942 148"/><path d="M 374 169 Q 430 158 510 162"/>
    </g>
    <g fill="none" stroke="rgba(25,12,5,.5)" stroke-width="1" opacity=".65">
      ${Array.from({ length: 9 }, (_, i) => `<path d="M ${714 + i * 4} 204 L ${730 + i * 4} 250"/>`).join('')}
    </g>` : '';

  const camoPattern = camo ? `
    <g clip-path="url(#${p}stockclip)" opacity=".85">
      <path d="M 740 104 L 792 122 L 770 152 L 722 144 Z" fill="#5d7075"/>
      <path d="M 850 100 L 910 102 L 936 128 L 872 130 Z" fill="#6e8184"/>
      <path d="M 928 150 L 990 158 L 982 196 L 940 184 Z" fill="#8d9c9c"/>
      <path d="M 780 180 L 842 198 L 826 230 L 770 214 Z" fill="#667a7d"/>
      <path d="M 870 208 L 946 238 L 920 258 L 862 232 Z" fill="#778b8d"/>
      <path d="M 772 250 L 802 258 L 786 272 L 762 264 Z" fill="#6b7d80"/>
    </g>` : '';
  const stockClip = `<clipPath id="${p}stockclip"><path d="${stock.split('M ').filter(Boolean).map((seg) => 'M ' + seg.split(' M ')[0]).join(' ')}"/></clipPath>`;

  // ---------------------------------------------------------------- bipod
  let bipodSVG = '';
  if (bipod.id !== 'none') {
    const w = bipod.id === 'heavy' ? 8 : 5.2;
    const legColor = bipod.id === 'heavy' ? '#22272a' : '#2d3235';
    const footW = bipod.id === 'heavy' ? 16 : 11;
    const sx = bipodAttach;
    bipodSVG = `
    <g>
      <rect x="${sx - 14}" y="185" width="28" height="10" rx="3" fill="url(#${darkMetalId})"/>
      <path d="M ${sx} 194 L ${sx - 52} 266" stroke="${legColor}" stroke-width="${w}" stroke-linecap="round"/>
      <path d="M ${sx} 194 L ${sx + 28} 266" stroke="${legColor}" stroke-width="${w}" stroke-linecap="round"/>
      <path d="M ${sx - 1} 202 L ${sx - 44} 258" stroke="rgba(255,255,255,.18)" stroke-width="1.3"/>
      <path d="M ${sx - 58} 267 L ${sx - 40} 267" stroke="${bipod.id === 'heavy' ? accent : '#16191b'}" stroke-width="5" stroke-linecap="round"/>
      <path d="M ${sx + 20} 267 L ${sx + 38} 267" stroke="${bipod.id === 'heavy' ? accent : '#16191b'}" stroke-width="5" stroke-linecap="round"/>
      <circle cx="${sx}" cy="195" r="6" fill="url(#${metalId})"/>
    </g>`;
  }

  // ---------------------------------------------------------------- scope
  const cy = 86;
  const big = optic.maxZoom >= 25, huge = optic.maxZoom >= 36, small = optic.maxZoom <= 6;
  const objR = small ? 17 : huge ? 32 : big ? 28 : optic.maxZoom >= 15 ? 24 : 20;
  const eyeR = small ? 16 : big ? 22 : 20;
  const tubeR = 12.5;
  const objX = 446, eyeX = 764;
  const scopeSVG = `
    <g>
      <!-- rings & bases -->
      <rect x="556" y="112" width="24" height="14" rx="3" fill="url(#${darkMetalId})"/>
      <rect x="652" y="112" width="24" height="14" rx="3" fill="url(#${darkMetalId})"/>
      <rect x="548" y="115" width="136" height="7" rx="2" fill="#1a1e21"/>
      <path d="M 558 100 L 578 100 L 578 114 L 558 114 Z" fill="url(#${darkMetalId})"/>
      <path d="M 654 100 L 674 100 L 674 114 L 654 114 Z" fill="url(#${darkMetalId})"/>
      <circle cx="568" cy="108" r="2.2" fill="#0c0f11"/><circle cx="664" cy="108" r="2.2" fill="#0c0f11"/>
      <!-- objective bell -->
      <path d="M 530 ${cy - tubeR} L 508 ${cy - tubeR} L 484 ${cy - objR} L 450 ${cy - objR} Q 440 ${cy} 450 ${cy + objR} L 484 ${cy + objR} L 508 ${cy + tubeR} L 530 ${cy + tubeR} Z" fill="url(#${scopeId})"/>
      <rect x="${objX - 8}" y="${cy - objR - 2}" width="14" height="${2 * objR + 4}" rx="5" fill="#0e1214"/>
      <rect x="${objX - 8}" y="${cy - objR + 2}" width="5" height="${2 * objR - 4}" rx="2.5" fill="url(#${glassId})"/>
      <path d="M 454 ${cy - objR + 5} L 486 ${cy - objR + 5}" stroke="rgba(255,255,255,.22)" stroke-width="2" stroke-linecap="round"/>
      <!-- main tube -->
      <rect x="508" y="${cy - tubeR}" width="196" height="${2 * tubeR}" fill="url(#${scopeId})"/>
      <path d="M 512 ${cy - tubeR + 3} L 700 ${cy - tubeR + 3}" stroke="rgba(255,255,255,.20)" stroke-width="1.6"/>
      <!-- rear bell -->
      <path d="M 702 ${cy - tubeR} L 716 ${cy - eyeR} L 756 ${cy - eyeR} L 756 ${cy + eyeR} L 716 ${cy + eyeR} L 702 ${cy + tubeR} Z" fill="url(#${scopeId})"/>
      <rect x="${eyeX - 10}" y="${cy - eyeR - 1}" width="16" height="${2 * eyeR + 2}" rx="6" fill="#0c1012"/>
      <rect x="${eyeX - 6}" y="${cy - eyeR + 3}" width="4" height="${2 * eyeR - 6}" rx="2" fill="#2b3236"/>
      <!-- turret cluster -->
      <rect x="586" y="${cy - tubeR - 10}" width="38" height="24" rx="5" fill="url(#${darkMetalId})"/>
      <rect x="598" y="${cy - tubeR - 34}" width="17" height="26" rx="3" fill="url(#${metalId})"/>
      ${[0, 1, 2, 3, 4].map((i) => `<path d="M ${600 + i * 3.3} ${cy - tubeR - 32} L ${600 + i * 3.3} ${cy - tubeR - 10}" stroke="rgba(0,0,0,.42)" stroke-width="1"/>`).join('')}
      <rect x="620" y="${cy - tubeR - 6}" width="8" height="34" rx="3" fill="url(#${darkMetalId})"/>
      <circle cx="606" cy="${cy - tubeR - 34}" r="1.8" fill="${accent}"/>
      <text x="636" y="${cy + 3.5}" font-family="Barlow, Arial, sans-serif" font-size="7.5" letter-spacing="1.4" fill="rgba(255,255,255,.46)" font-weight="600">${escapeXml(optic.name.toUpperCase())}</text>
    </g>`;

  // -------------------------------------------------------------- receiver
  const isBolt = action.id === 'bolt';
  const magPath = isBolt
    ? `M 586 172 L 634 172 L 628 205 Q 626 212 618 213 L 588 213 Q 580 210 581 202 Z`
    : `M 588 172 L 638 172 L 646 240 Q 646 248 636 250 L 602 250 Q 594 248 593 239 Z`;
  const receiverSVG = `
    <g>
      <!-- magazine -->
      <path d="${magPath}" fill="url(#${darkMetalId})"/>
      <path d="M 588 181 L 632 181" stroke="rgba(255,255,255,.16)" stroke-width="1.4"/>
      <path d="M 585 205 L 628 205" stroke="${accent}" stroke-width="2" opacity=".8"/>
      <!-- trigger guard + blade -->
      <path d="M 694 172 Q 704 196 730 196 Q 748 196 750 174" fill="none" stroke="#181c1f" stroke-width="6" stroke-linecap="round"/>
      <path d="M 716 174 Q 713 192 704 202" fill="none" stroke="${accent}" stroke-width="4.5" stroke-linecap="round"/>
      <!-- action body -->
      <rect x="544" y="122" width="182" height="52" rx="7" fill="url(#${darkMetalId})"/>
      <rect x="544" y="122" width="182" height="9" rx="4" fill="url(#${metalId})" opacity=".55"/>
      <!-- ejection port -->
      <rect x="590" y="129" width="66" height="19" rx="4" fill="#121618"/>
      <rect x="596" y="133" width="44" height="9" rx="2" fill="#2a3034"/>
      <text x="548" y="165" font-family="Barlow, Arial, sans-serif" font-size="8.2" letter-spacing="1.5" fill="rgba(255,255,255,.42)" font-weight="600">LONGSHOT ARMS · ${escapeXml(cal.short.toUpperCase())}</text>
      <!-- bolt or charging handle -->
      ${isBolt ? `
        <circle cx="680" cy="148" r="11" fill="url(#${metalId})"/>
        <circle cx="680" cy="148" r="4" fill="#1b2023"/>
        <path d="M 680 154 L 700 194" stroke="url(#${metalId})" stroke-width="9" stroke-linecap="round"/>
        <circle cx="704" cy="199" r="12" fill="url(#${darkMetalId})"/>
        <circle cx="700" cy="195" r="3.5" fill="rgba(255,255,255,.25)"/>` : `
        <rect x="660" y="126" width="34" height="8" rx="4" fill="url(#${metalId})"/>
        <rect x="688" y="132" width="8" height="22" rx="4" fill="url(#${metalId})"/>
        <circle cx="592" cy="125" r="4" fill="${accent}"/>`}
    </g>`;

  // ----------------------------------------------------------------- barrel
  const bTop0 = 131, bTop1 = 139, bBot0 = 166, bBot1 = 156;
  const barrelSVG = `
    <g>
      <path d="M 552 ${bTop0} L ${muzzleX} ${bTop1} L ${muzzleX} ${bBot1} L 552 ${bBot0} Z" fill="url(#${metalId})"/>
      <path d="M 552 ${bTop0 + 5} L ${muzzleX + 8} ${bTop1 + 5}" stroke="rgba(255,255,255,.26)" stroke-width="1.6"/>
      <path d="M 550 150 L ${muzzleX + 10} 147" stroke="rgba(0,0,0,.34)" stroke-width="1.6"/>
      <path d="M 552 ${bTop0 + 15} L ${muzzleX + 30} ${bTop1 + 11}" stroke="rgba(0,0,0,.25)" stroke-width="1.2"/>
      <path d="M 552 ${bBot0 - 6} L ${muzzleX + 30} ${bBot1 - 4}" stroke="rgba(0,0,0,.24)" stroke-width="1.2"/>
      <!-- barrel shoulder -->
      <rect x="534" y="128" width="20" height="42" rx="3" fill="url(#${darkMetalId})"/>
      <text x="${muzzleX + 26}" y="${bTop1 + 27}" font-family="Barlow, Arial, sans-serif" font-weight="700" font-size="9.5" letter-spacing="1.2" fill="rgba(255,255,255,.4)" transform="rotate(-4 ${muzzleX + 26} ${bTop1 + 27})">1:${Number(cfg.twist).toFixed(1)} · ${barrelLen}"</text>
    </g>`;

  // ---------------------------------------------------------- muzzle device
  let deviceSVG = '';
  if (muzzle.id === 'none') {
    deviceSVG = `<rect x="${deviceX}" y="137" width="${Math.max(6, muzzleLen)}" height="26" rx="3" fill="url(#${darkMetalId})"/>
      <path d="M ${deviceX + 2} ${bTop1} L ${muzzleX} ${bTop1}" stroke="rgba(255,255,255,.2)" stroke-width="1.4"/>`;
  } else if (muzzle.id === 'suppressor') {
    const y = 127, h = 40;
    deviceSVG = `
      <g>
        <rect x="${deviceX}" y="${y}" width="${muzzleLen + 4}" height="${h}" rx="12" fill="url(#${darkMetalId})"/>
        <rect x="${deviceX + 2}" y="${y + 2}" width="${muzzleLen}" height="12" rx="6" fill="rgba(255,255,255,.10)"/>
        ${[0, 1, 2, 3, 4].map((i) => `<path d="M ${deviceX + 12 + i * 10} ${y + 2} L ${deviceX + 12 + i * 10} ${y + h - 2}" stroke="rgba(0,0,0,.45)" stroke-width="2"/>`).join('')}
        <rect x="${deviceX + 5}" y="${y + h - 10}" width="${muzzleLen - 10}" height="3" fill="${accent}" opacity=".85"/>
        <circle cx="${deviceX + 8}" cy="${y + 9}" r="4.5" fill="#080a0b"/>
      </g>`;
  } else {
    const slots = muzzle.id === 'compact' ? 2 : 3;
    const y = 132, h = 32;
    deviceSVG = `
      <g>
        <rect x="${deviceX}" y="${y}" width="${muzzleLen + 2}" height="${h}" rx="5" fill="url(#${darkMetalId})"/>
        <rect x="${deviceX + 2}" y="${y + 2}" width="${muzzleLen - 4}" height="7" rx="3" fill="rgba(255,255,255,.14)"/>
        ${Array.from({ length: slots }, (_, i) => `<rect x="${deviceX + 6 + i * ((muzzleLen - 8) / slots)}" y="${y + 6}" width="${Math.max(4, (muzzleLen - 10) / slots - 4)}" height="${h - 12}" rx="3" fill="#07090a"/>`).join('')}
        <rect x="${deviceX + 1}" y="${y + h - 6}" width="${muzzleLen - 2}" height="2.5" fill="${accent}" opacity=".8"/>
      </g>`;
  }

  // ------------------------------------------------------------- assemble
  const shadowRx = (1012 - minX) * 0.43;
  const shadowCx = (minX + 1012) / 2 + 8;
  const clipPathDef = stockClip.replace('<clipPath', `<clipPath`).replace('</clipPath>', '</clipPath>');
  const clipDefs = camo ? clipPathDef : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" role="img" aria-label="${escapeXml(cfg.name)} — custom precision rifle" preserveAspectRatio="xMidYMid meet" class="rifle-svg">
    ${defs}${clipDefs}
    <ellipse cx="${shadowCx}" cy="272" rx="${shadowRx}" ry="13" fill="url(#${shadowId})"/>
    ${bipodSVG}
    <!-- stock / chassis -->
    <path d="${stock}" fill="url(#${chassis.wood ? woodId : stockId})" fill-rule="evenodd"/>
    ${camoPattern}
    ${woodGrain}
    ${cheek}
    <path d="${fore}" fill="url(#${chassis.wood ? woodId : stockId})" fill-rule="evenodd"/>
    ${wood ? `<path d="M 536 196 L 540 190 L 548 190 L 548 198 L 540 200 Z" fill="${accent}"/>` : ''}
    ${(chassis.id === 'carbon' || chassis.id === 'alloy' || chassis.id === 'magnesium') ? `<rect x="${Math.max(muzzleX + 70, 340)}" y="191" width="${Math.max(40, 540 - Math.max(muzzleX + 70, 340))}" height="6" rx="2" fill="#181c1f"/><rect x="${Math.max(muzzleX + 94, 364)}" y="193" width="16" height="2" fill="${accent}" opacity=".8"/>` : ''}
    ${barrelSVG}
    ${deviceSVG}
    ${receiverSVG}
    ${scopeSVG}
  </svg>`;
}

function hexToRgb(hex) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}
export function lighten(hex, amt) { const [r, g, b] = hexToRgb(hex); return rgbToHex(r + amt, g + amt, b + amt); }
export function darken(hex, amt) { const [r, g, b] = hexToRgb(hex); return rgbToHex(r - amt, g - amt, b - amt); }
function escapeXml(s) { return String(s ?? '').replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c])); }

/** Small top-down reticle illustration for optic selection cards. */
export function reticleSVG(optic, size = 72) {
  const cx = size / 2, cy = size / 2;
  const common = `stroke="#ece7dc" fill="none" stroke-linecap="round"`;
  let inner = '';
  if (optic.reticle === 'duplex') {
    inner = `<path d="M ${cx - 30} ${cy} H ${cx - 10} M ${cx + 10} ${cy} H ${cx + 30} M ${cx} ${cy - 30} V ${cy - 10} M ${cx} ${cy + 10} V ${cy + 30}" ${common} stroke-width="3.2"/>
      <path d="M ${cx - 10} ${cy} H ${cx + 10} M ${cx} ${cy - 10} V ${cy + 10}" ${common} stroke-width="1"/>
      <circle cx="${cx}" cy="${cy}" r="1.4" fill="#ff7a2f"/>`;
  } else if (optic.reticle === 'circle') {
    inner = `<circle cx="${cx}" cy="${cy}" r="15" ${common} stroke-width="1.3"/>
      <path d="M ${cx - 30} ${cy} H ${cx - 17} M ${cx + 17} ${cy} H ${cx + 30} M ${cx} ${cy - 30} V ${cy - 17} M ${cx} ${cy + 17} V ${cy + 30}" ${common} stroke-width="1.6"/>
      <circle cx="${cx}" cy="${cy}" r="2.2" fill="#ff5b3a"/>`;
  } else {
    const tree = optic.reticle === 'tree';
    inner = `<path d="M ${cx - 30} ${cy} H ${cx - 3} M ${cx + 3} ${cy} H ${cx + 30} M ${cx} ${cy - 30} V ${cy - 3} M ${cx} ${cy + 3} V ${cy + 30}" ${common} stroke-width="1.2"/>
      ${[1, 2, 3, 4].map((i) => `<path d="M ${cx - i * 5} ${cy} v 2.2 M ${cx + i * 5} ${cy} v 2.2 M ${cx} ${cy - i * 5} h 2.2 M ${cx} ${cy + i * 5} h 2.2" ${common} stroke-width="1"/>`).join('')}
      ${tree ? [1, 2, 3, 4].map((i) => `<path d="M ${cx - i * 4} ${cy + 8 + i * 4.5} H ${cx + i * 4} M ${cx - i * 4} ${cy + 8 + i * 4.5} v 2 M ${cx + i * 4} ${cy + 8 + i * 4.5} v 2" ${common} stroke-width=".9"/>`).join('') : ''}
      <circle cx="${cx}" cy="${cy}" r="1.6" fill="#ff7a2f"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
    <circle cx="${cx}" cy="${cy}" r="${cx}" fill="#0e1414"/>
    <circle cx="${cx}" cy="${cy}" r="${cx - 1}" fill="none" stroke="rgba(255,255,255,.14)"/>
    ${inner}
  </svg>`;
}
