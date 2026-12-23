# 타파

스트레스받을 때 키보드를 막 두드려 부수는 웹 게임입니다. 비 오는 호수에 서 있는 콘크리트 글자를 자판을 마구 쳐서 산산조각 내면, 폭풍이 걷히고 수면이 잔잔해집니다.

![자판을 막 쳐서 콘크리트 글자를 부수는 장면](docs/mash.jpg)

| 시작 | 마지막 엔터 | 고요 |
|---|---|---|
| ![비 오는 호수에 선 콘크리트 글자](docs/start.jpg) | ![거대한 엔터 키가 글자를 부수는 장면](docs/enter.jpg) | ![폭풍이 걷힌 새벽 호수](docs/calm.jpg) |

## 하는 법

1. 아무 키나 막 칩니다. 오타는 없습니다.
2. 오른쪽 아래 엔터 칸이 차면 `Enter`를 내려칩니다.
3. 다 부수면 다음에 부술 말을 여섯 자까지 직접 새길 수 있습니다.

WebGL 2를 쓰는 최신 크롬이나 엣지에서 하드웨어 가속을 켜고 여는 것을 권합니다. 소리가 납니다.

## 내 컴퓨터에서 실행하기

설치나 빌드가 필요 없습니다. 다만 `index.html`을 더블클릭하면 브라우저가 파일을 막으므로, 이 폴더에서 간단한 서버를 켜야 합니다.

```
python -m http.server 8000
```

그다음 브라우저에서 http://localhost:8000 을 엽니다.

## 구성

| 위치 | 내용 |
|---|---|
| `src/main.js` | 게임 진행과 입력 |
| `src/world.js` | 호수, 비, 조명, 키캡, 화면 효과 |
| `src/fracture.js` | 글자를 콘크리트 덩어리로 만들고 조각내기 |
| `src/audio.js` | 소리 합성 (녹음 파일 없음) |
| `assets/` | 미리 계산한 하늘과 산, 콘크리트 표면, 물보라 |
| `bake/` | `assets/`를 만든 파이썬 코드. 게임 실행에는 필요 없음 |
| `lib/` | 함께 넣은 외부 라이브러리와 글꼴 |

`assets/`를 다시 만들려면 `numpy numba scipy pillow opencv-python`을 설치하고 이 폴더에서 실행합니다.

```
mkdir -p bake/dem
python bake/dem.py
python bake/sky.py cloud storm && python bake/sky.py mount storm hi
python bake/sky.py cloud dawn && python bake/sky.py mount dawn hi
python bake/mats.py
python bake/splash.py
```

## 출처

- [three.js](https://threejs.org) 0.170, MIT ([전문](licenses/three.txt))
- [Rapier](https://rapier.rs) 0.14, Apache 2.0 ([전문](licenses/rapier.txt))
- [Black Han Sans](https://github.com/zesstype/Black-Han-Sans), SIL OFL 1.1 ([전문](licenses/black-han-sans.txt)). 웹용 woff2로 변환해 넣었습니다.
- IBM Plex Sans KR, SIL OFL 1.1. Google Fonts에서 불러옵니다.
- 산의 지형: 미국 지질조사국(USGS) 3DEP 고도 자료, [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/)
