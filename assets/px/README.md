# 픽셀 에셋 연결 규격 (렌더 파이프라인 쪽)

기준 문서는 아트 폴더의 `docs/STYLE_BIBLE.md`(640×360, 32px 타일, 월드 48 → 픽셀 32)입니다.
이 문서는 **게임이 그 에셋을 어떻게 읽는지**와, 스타일 바이블에 없는 부분에 대해 파이프라인이 제안하는 확장을 적습니다.

## 반영 방법

```
python3 scripts/sync-art.py            # ~/orca/projects/web_scroll_game-art → public/assets/px/ 복사 + manifest.json 생성
```

게임은 `manifest.json`에 적힌 파일만 불러옵니다(없는 파일을 요청해 콘솔 오류가 나지 않게). 실제 에셋이 없는 시트·클립은
코드로 구운 플레이스홀더가 대신하며, **같은 이름이면 실제 에셋이 플레이스홀더를 덮어씁니다**(클립 단위).

| 파일 | 게임 안 시트 이름 |
|---|---|
| `sprites/kkukku/kkukku_base.json` | `kkukku` |
| `sprites/outfits/outfits.json` | `outfit` |
| `sprites/enemies/enemy_<k>.json` | `<k>` (rat, spear, bat, cobra, brute) |
| `sprites/enemies/boss_*.json` | `boss` |
| `traps/traps_items.json` | `prop` |
| `effects/fx.json`, `ui/ui_hud.json` | `fx`, `ui_hud` |
| `tilesets/chN_<테마>_tiles.json` | 테마 타일셋 (hills, box, toy, candy, castle) |
| `backgrounds/chN_<테마>_L0~L3.png` | 패럴랙스 L0~L3 |
| `palettes/master_palette.json` | `kkukku_gold_swap`, `kkukku_shadow_swap` 팔레트 스왑 표 |

## 스프라이트 JSON (STYLE_BIBLE 2-5 그대로)

```json
{
  "meta": { "image": "kkukku_base.png", "size": {"w": 512, "h": 640}, "cell": {"w": 64, "h": 64} },
  "frames": {
    "idle_0": { "x": 0, "y": 0, "w": 64, "h": 64, "pivot": {"x": 32, "y": 58},
                "anchors": { "head": {"x": 44, "y": 28}, "neck": {"x": 39, "y": 44, "scarfFrame": 0} } }
  },
  "animations": { "idle": { "frames": ["idle_0", "idle_1"], "fps": 6, "loop": true } }
}
```

- `pivot`은 발바닥 중앙(공중 적은 몸 중심). 게임 좌표 `(x, y)`가 피벗에 정수 스냅됩니다. 프레임 크기는 자유(잘라 낸 프레임도 됨).
- 모든 스프라이트는 **오른쪽을 보는 기준**, 왼쪽은 가로 반전합니다. 스프라이트 회전은 하지 않습니다.

### 파이프라인이 추가로 읽는 선택 필드 (없어도 됨)

| 위치 | 필드 | 뜻 |
|---|---|---|
| `animations.<clip>` | `events: {"2": "step"}` | 그 프레임에 들어설 때 이벤트(예: 발소리 먼지) |
| `animations.<clip>` | `next: "idle"` | 원샷이 끝나면 이어서 재생할 클립 |
| `animations.<clip>` | `by: "dist"`, `stride: 112` | 이동 거리(월드 단위)로 프레임 선택 — 발 미끄러짐 없는 걷기/달리기 |
| `animations.<clip>` | `by: "u"` | 게임 상태의 진행도(0~1)로 프레임 선택(예: 공격 0.15초 동안 4프레임) |
| `frames.<f>.anchors` | `tail: {x, y, a, c}` | 꼬리 뿌리 위치·각도·말림. 있으면 꼬리를 2차 스프링으로 따로 그림(본체에 꼬리가 없는 시트용) |
| `frames.<f>.anchors` | `hide: 1` | 이 프레임에선 의상 레이어를 숨김(공중 회전 등) |
| `frames.<f>.anchors.neck` | `front: 0~7` | `neck_<id>_front_<n>` 방향별 목도리가 있으면 그것을 고름 |

## 꾸꾸 (`kkukku`) — 20클립

`idle sit sleep walk run jump_up jump_fall land dash claw_1 claw_2 claw_3 air_spin guard parry cling hang climb hurt die`

게임 상태 → 클립: 죽음 `die`, 매달림/올라서기/벽타기 `hang/climb/cling`, 피격 `hurt`, 대시 `dash`, 공격 `claw_1~3`·`air_spin`(4타),
막기 `guard`(패링 성공 0.2초는 `parry`), 공중 `jump_up`(상승)/`jump_fall`, 달리기(>130) `run`, 걷기 `walk`, 착지 `land`,
4초 대기 `sit`, 12초 `sleep`, 나머지 `idle`. 클립이 없으면 `parry→guard`, `jump_fall→jump_up` 등으로 대체합니다.

### 의상 합성 (`outfit`)

순서: `neck_<id>_back_<0~2>` → 본체 → `neck_<id>_front` → `head_<모자>`. 각 파츠의 `pivot`이 본체 프레임의 `anchors.neck` / `anchors.head`에 붙습니다.
`back_0~2`는 목도리 끝의 **스프링 시뮬레이션 각도**로 고릅니다(0 늘어짐, 1 중간, 2 뒤로 날림). 모자 이름은 `ribbon nightcap patch shades crown`.
`gold`는 본체를 `kkukku_gold_swap`으로, 그림자 꾸꾸는 `kkukku_shadow_swap`(+외곽선 분홍)으로 팔레트 스왑합니다.
본체 팔레트가 `master_palette.json`의 꾸꾸 색과 **정확히 같아야** 스왑이 먹습니다.

## 적 — 상태별 클립 후보 (앞에서부터 있는 것을 씀)

| 게임 상태 | 후보 |
|---|---|
| 이동 중 patrol/chase | `walk`, `idle`, `float` |
| 멈춤 idle/alert/patrol | `alert`(alert일 때), `idle`, `float` |
| wind / swind / cwind | 같은 이름, `wind`, `swind`, `cwind` |
| strike | `strike`, `slam` |
| rec | `rec`, `idle`, `float` |
| hurt / guard / stun / charge | `hurt→stun`, `guard`, `stun`, `charge→walk` |
| orbs·pillars·summon / intro / tele / sleep | `cast`, `intro→cast`, `tele→float`, `sleep` |
| dead | `dead` |
| 박쥐 | `fly`, `wind`, `dive`, `dead` |
| 코브라 | 숨음 `hide`, 솟음 `up`(`rise`), `wind`, `dead` |

맞은 순간은 흰색 실루엣, 공격 예비동작 중엔 외곽선 `#241926`만 빨강으로 깜빡이는 팔레트 스왑을 씁니다.

## 함정·아이템 (`prop`, `traps/traps_items.json`) — 플레이스홀더가 쓰는 클립 이름

`bell`(4f 회전) `churu` `gold` `heart` `cp_off` `cp_on` `exit`(4f) `torch`(4f) `dartgun`(대기) `dartgun_warm`(발사 직전 2f)
`pencil_0~3`(연필 4색) `orb` `orb_own`(되받아친 구슬) `venom` `burr`(밤송이) `spike`(5f: 솟아오른 정도 20%~100%) `plate_0/1` `ghost`(유령 꾸꾸).
철문·덥석 집게·날아다니는 이불·흔들 줄은 길이가 바뀌어 정수 사각형으로 그립니다(타일 이미지가 오면 9-슬라이스로 교체 예정).
무너지는 바닥은 타일셋의 `loose_0/1/2`를 씁니다.

## 타일셋 (STYLE_BIBLE 2-4 그대로)

`solid_<0~15>`(이웃이 땅이면 비트: 상1 우2 하4 좌8, `solid_15` 땅속), 땅속 타일 22%는 `solid_var_0~3`,
통과 발판 `platform_l/m/r`, 스크래처 벽(바깥쪽 면) `scratch_<l|r>_<top|mid|bot>`, 바닥 장식 `decor_0~3`(땅 위 빈 칸에 20% 확률).

## 배경

`L0`(하늘, 고정) `L1 0.08` `L2 0.22` `L3 0.42`(가로 스크롤 비율), 세로는 0/0.04/0.10/0.18. 640×360, 가로 심리스.
화면이 640보다 넓으면 L1~L3는 반복, L0는 가운데 두고 가장자리 색으로 채웁니다. 레이어 아래가 비면 그 레이어 맨 아랫줄 색으로 채웁니다.

## 화면

내부 버퍼 세로 360(기기에 따라 정수 배율이 맞도록 0.8~1.25배 안에서 조정), 가로는 기기 비율대로 확장(최대 852 비율).
`?vec` 예전 벡터 그래픽, `?pxph` 실제 에셋 없이 플레이스홀더만, `?pxh=270` 내부 해상도 변경(점검용).
