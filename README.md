# Neon 3D Cyber-Tetris: Ultimate Overdrive Edition

[![Play Live](https://img.shields.io/badge/PLAY_LIVE-GitHub_Pages-00f3ff?style=for-the-badge)](https://ozgunsero.github.io/neon-3d-cyber-tetris/)

Tarayıcı üzerinden doğrudan oynanabilen, **Three.js (WebGL)** tabanlı 3D parçacık patlamaları, dinamik kamera sarsıntısı & hit-stop efektleri, 4 özel **Overdrive Power-Up** yeteneği, **Web Audio API** prosedürel synth ses/müzik motoru, başarım sistemi ve hibrit liderlik tablosuna sahip eksiksiz bir 3D Tetris web uygulaması.

**Canlı Oyna / Play Live:** https://ozgunsero.github.io/neon-3d-cyber-tetris/

---

## Özellikler / Features

- **3D Görsel Estetik & Post-Processing:** Kenarları pahlı yarı saydam cam/neon küpler, wireframe Ghost Piece, 3D holografik Hold & 3'lü Next önizlemeleri, seviyeye göre renk değiştiren siberpunk zemin ızgarası, `HalfFloatType` `EffectComposer` (`UnrealBloomPass`, `AfterimagePass`, kromatik sapma/flaş shader'ı).
- **Fizik Tabanlı Parçalanma & Efektler:** Satır temizlemede yerçekimli 3D debris parçacıkları, kıvılcımlar, 3D şok dalgaları, uçuşan 3D skor/kombo metinleri, blok yerleşme esnemesi ve Game Over zincirleme yıkım sekansı.
- **3 Oyun Modu:**
  - **Overdrive:** Özel güçlendirici blokları ve enerji barı aktif.
  - **Klasik (Classic Purist):** Saf SRS Tetris yetenek modu.
  - **Sprint (40 Satır):** Milisaniye hassasiyetli kronometre ile 40 satır yarışı.
- **4 Overdrive Güçlendiricisi:**
  - **Plazma Bomba (`B`):** 5×5 alanı patlatır.
  - **Orbital Lazer (`E`):** En alttaki 3 satırı 3D lazer ışınlarıyla eritir.
  - **Chrono Stasis (`Q`):** 8 saniye boyunca düşüş hızını %60 yavaşlatır, hareket izi (`AfterimagePass`) ve low-pass ses filtresi uygular.
  - **Yerçekimi Dalgası (`F`):** Patlamalar sonrası havada asılı kalan blokları çöktürerek Cascade kombo tetikler.
- **Prosedürel Ses Motoru:** Harici ses dosyası olmadan Web Audio API ile sentezlenen dinamik synthwave BGM (seviye arttıkça BPM yükselir) ve 16 gerçek zamanlı SFX.
- **Modern Tetris Kuralları / Modern rules:** T-Spin ve T-Spin Mini algılama, Kusursuz Temizlik (Perfect Clear) bonusu.
- **Özelleştirilebilir Kontroller / Key remapping:** Ayarlar > Kontroller bölümünden her eylem için tuş atama, DAS (tekrar gecikmesi, 50–300 ms) ve ARR (tekrar hızı, 0–100 ms) ayarı, tek tıkla varsayılan tuşlara dönüş.
- **Otomatik Kalite / Auto quality:** Varsayılan `Otomatik` grafik kalitesi cihaz performansına göre ayarlanır; Düşük / Orta / Yüksek elle de seçilebilir.
- **Erişilebilirlik / Accessibility:** `prefers-reduced-motion` desteği (kamera sarsıntısı, flaş ve yoğun animasyonlar azaltılır), görünür etiketlerle eşleşen ARIA etiketleri.
- **Onay Pencereleri / Confirm dialogs:** Devam eden bir oyunda Yeniden Başlat veya Ana Menü seçildiğinde ilerleme kaybolmadan önce onay istenir.
- **Kişisel Rekor & Sıralama / Personal best & rank:** Sonuç ekranında kaydedilen skorun tablodaki sırası (`#3` gibi) ve kişisel rekor rozeti gösterilir.
- **Liderlik Tablosu Hedefleri / Leaderboard targets:** Tablodaki hazır kayıtlar gerçek oyuncu değil, `HEDEF` etiketiyle gösterilen hedef skorlardır. Sprint modunda süresi 0 olan geçersiz kayıtlar reddedilir ve eski hatalı kayıtlar otomatik temizlenir.
- **Kendi Sunucusunda Fontlar / Self-hosted fonts:** Chakra Petch, Rajdhani ve JetBrains Mono `@fontsource` paketleriyle projeye dahildir; Google Fonts'a istek gönderilmez, oyun çevrimdışı da aynı görünür.
- **Kişiselleştirme & Sosyal:** 3 görsel tema (*Cyber Neon*, *Emerald Matrix*, *Solar Flare*), Türkçe/İngilizce anlık dil değişimi, grafik kalitesi ölçekleme, akıllı duraklatma (`Esc`/`P` + `visibilitychange` + 3-2-1 geri sayım), 8 başarım (Toast bildirimli) ve REST API'ye hazır hibrit liderlik tablosu.
- **Mobil / Dokunmatik Uyumlu:** `100dvh` & safe-area desteği, dokunmatik kaydırma/dokunma jestleri ve ekran altı kontrol butonları.

---

## Kontroller / Controls

| Tuş / Key | Eylem / Action |
| --- | --- |
| `←` `→` / `A` `D` | Sola / Sağa Hareket |
| `↑` / `W` / `X` | Saat Yönünde Döndür |
| `Z` | Saat Yönünün Tersine Döndür |
| `↓` / `S` | Yavaş Düşür (Soft Drop) |
| `Space` | Anında Düşür (Hard Drop) |
| `C` / `Shift` | Hold |
| `B` | Plazma Bomba (35 Enerji) |
| `E` | Orbital Lazer (50 Enerji) |
| `Q` | Chrono Stasis (30 Enerji) |
| `F` | Yerçekimi Dalgası (25 Enerji) |
| `Esc` / `P` | Duraklat (Pause) |
| `M` | Sesi Kapat / Aç (Mute) |

Tüm tuşlar **Ayarlar > Kontroller** bölümünden değiştirilebilir. / All keys can be remapped in **Settings > Controls**.

### Dokunmatik Jestler / Touch Gestures

| Jest / Gesture | Eylem / Action |
| --- | --- |
| Dokun / Tap | Döndür / Rotate |
| Sola / sağa kaydır / Swipe left / right | Sola / Sağa Hareket / Move |
| Aşağı kaydır / Swipe down | Yavaş Düşür / Soft drop |
| Hızlıca aşağı fırlat / Flick down | Anında Düşür / Hard drop |

Ekran altındaki butonlar (Sol, Sağ, İn, Bırak, Döndür, Tut, Duraklat) jestlerle birlikte kullanılabilir. / On-screen buttons work alongside gestures.

---

## Yerel Geliştirme / Local Development

```bash
npm install
npm run dev
```

Üretim derlemesi için / Production build:

```bash
npm run build
```

Testler ve lint / Tests and lint:

```bash
npm test        # vitest run
npm run lint    # eslint .
```
