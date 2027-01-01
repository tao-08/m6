# 車内放送の音声

`train.php` の車内放送。合成音声で作り置きしたもので、実在の放送の録音・声のまねは使っていない。

- 音声合成: [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) v1.0 の声 `jf_alpha`（モデルのライセンスは Apache License 2.0）
- モデルのファイル: [onnx-community/Kokoro-82M-v1.0-ONNX](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) の `onnx/model.onnx`・`voices/jf_alpha.bin`、元の `config.json`
- セリフは、駅の放送によくある型で書いたもの（実在の放送の書き写しではない）。ドアの左右はゲームの眺めに合わせた

## 作り直すとき

声の高さは ffmpeg の rubberband で 1.5 半音下げている。

下を `make.py` にしてモデルのファイルと同じ場所で実行する（`pip install "misaki[ja]" onnxruntime faster-whisper "av<16"`、ffmpeg が要る）。
書き起こし（ASR）と発音記号（PH）が出るので、読み違いがないか確かめる。「山手線」「大江戸線」は読み違えるので「やまのて線」「オオエド線」と書く。新宿の「次は」は「中央線」と「快速」を別々に合成し、間に 0.25 秒の無音を入れてつなぐ。

```python
import json, sys, numpy as np, onnxruntime as ort, wave
from misaki import ja
g2p = ja.JAG2P()
vocab = json.load(open('config.json'))['vocab']
sess = ort.InferenceSession('model.onnx')
def one(text, voice, speed):
    ph = g2p(text)
    ph = ph if isinstance(ph, str) else ph[0]
    ids = [vocab[c] for c in ph if c in vocab]
    assert 0 < len(ids) < 510, text
    style = np.fromfile(f'{voice}.bin', dtype=np.float32).reshape(-1, 1, 256)[len(ids)]
    a = sess.run(None, {'input_ids': np.array([[0, *ids, 0]], np.int64), 'style': style, 'speed': np.array([speed], np.float32)})[0]
    return ph, a.reshape(-1)
def trim(a):
    i = np.where(np.abs(a) > 0.008)[0]
    return a[max(0, i[0] - 500):i[-1] + 1500]
def say(sentences, voice='jf_alpha', speed=0.95, gap=0.35):
    parts, phs = [], []
    for s in sentences:
        ph, a = one(s, voice, speed)
        phs.append(ph); parts += [trim(a), np.zeros(int(24000 * gap), np.float32)]
    return phs, np.concatenate(parts[:-1])
def save(path, a):
    a = a / max(1e-6, np.abs(a).max()) * 0.9
    with wave.open(path, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000); w.writeframes((a * 32767).astype('<i2').tobytes())
from faster_whisper import WhisperModel
import subprocess
asr = WhisperModel('small', compute_type='int8')
R, L = 'お出口は、右側です。', 'お出口は、左側です。'
def nx(name, side, lines, head=()):
    return [*head, f'次は、{name}、{name}。', side, f'{lines}は、お乗り換えです。']
def sn(name, side, *tail):
    return [f'まもなく、{name}、{name}。', side, *tail]
CLIPS = {
  'next_shinjuku': nx('新宿', R, 'やまのて線、埼京線、湘南新宿ライン、中央総武線各駅停車、小田急線、京王線、地下鉄各線', ['この電車は、中央線、快速、東京ゆきです。']),
  'soon_shinjuku': sn('新宿', R),
  'next_yotsuya': nx('四ツ谷', R, '中央総武線各駅停車、地下鉄丸ノ内線、南北線'),
  'soon_yotsuya': sn('四ツ谷', R),
  'next_ochanomizu': nx('御茶ノ水', R, '中央総武線各駅停車、地下鉄丸ノ内線、千代田線'),
  'soon_ochanomizu': sn('御茶ノ水', R),
  'next_kanda': nx('神田', R, 'やまのて線、京浜東北線、地下鉄銀座線'),
  'soon_kanda': sn('神田', R),
  'next_tokyo': nx('終点、東京', L, '新幹線、やまのて線、京浜東北線、東海道線、横須賀線、総武線快速、京葉線、地下鉄丸ノ内線'),
  'soon_tokyo': sn('終点、東京', L, 'ご乗車、ありがとうございました。'),
  # 中央線各駅停車（西行き）。秋葉原〜御茶ノ水は短いので、御茶ノ水の「次は」に乗り換えを入れない
  'next_local_ochanomizu': ['次は、御茶ノ水、御茶ノ水。', L],
  'soon_local_ochanomizu': sn('御茶ノ水', L),
  'next_local_suidobashi': nx('水道橋', L, '都営地下鉄三田線'),
  'soon_local_suidobashi': sn('水道橋', L),
  'next_local_iidabashi': nx('飯田橋', R, '地下鉄東西線、有楽町線、南北線、都営地下鉄オオエド線'),
  'soon_local_iidabashi': sn('飯田橋', R),
  'next_local_ichigaya': nx('市ケ谷', R, '地下鉄有楽町線、南北線、都営地下鉄新宿線'),
  'soon_local_ichigaya': sn('市ケ谷', R),
  'next_local_yotsuya': nx('四ツ谷', R, '中央線快速、地下鉄丸ノ内線、南北線'),
  'soon_local_yotsuya': sn('四ツ谷', R),
  # 信濃町〜千駄ケ谷と代々木〜新宿も短いので、乗り換えは「まもなく」に入れる
  'next_local_shinanomachi': ['次は、信濃町、信濃町。', R],
  'soon_local_shinanomachi': sn('信濃町', R),
  'next_local_sendagaya': ['次は、千駄ケ谷、千駄ケ谷。', L],
  'soon_local_sendagaya': sn('千駄ケ谷', L, '都営地下鉄オオエド線は、お乗り換えです。'),
  'next_local_yoyogi': nx('代々木', L, 'やまのて線、都営地下鉄オオエド線'),
  'soon_local_yoyogi': sn('代々木', L),
  'next_local_shinjuku': ['次は、新宿、新宿。', R],
  'soon_local_shinjuku': sn('新宿', R, 'やまのて線、埼京線、湘南新宿ライン、中央線快速、小田急線、京王線、地下鉄各線は、お乗り換えです。'),
}
total = 0
for name, sentences in CLIPS.items():
    phs, a = say(sentences)
    save(f'{name}.wav', a)
    subprocess.run(['ffmpeg','-loglevel','error','-y','-i',f'{name}.wav','-af','rubberband=pitch=0.917:formant=preserved,alimiter=limit=0.9:level=false','-ac','1','-b:a','48k',f'{name}.mp3'], check=True)
    total += len(a) / 24000
    print('##', name, round(len(a) / 24000, 1), 's')
    print('PH ', ' | '.join(phs))
    print('ASR', ''.join(s.text for s in asr.transcribe(f'{name}.wav', language='ja')[0]))
print(total)
```
