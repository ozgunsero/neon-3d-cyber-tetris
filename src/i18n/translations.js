/**
 * Localization dictionary and interpolation helper for Neon 3D Cyber-Tetris.
 * Supports Turkish ('tr') and English ('en').
 */

export const TRANSLATIONS = {
  tr: {
    app: {
      title: 'NEON 3D CYBER-TETRIS',
      subtitle: 'ULTIMATE OVERDRIVE EDITION',
      tagline: 'Üç boyutlu, neon ışıklı Tetris.',
      version: 'v1.1.1 OVERDRIVE',
    },
    menu: {
      play: 'OYNA',
      selectMode: 'MOD SEÇİMİ',
      start: 'BAŞLAT',
      leaderboard: 'LİDERLİK TABLOSU',
      achievements: 'BAŞARIMLAR',
      settings: 'AYARLAR',
      controls: 'KONTROLLER',
      back: 'GERİ',
      close: 'KAPAT',
    },
    modes: {
      overdrive: {
        name: 'OVERDRIVE',
        desc: 'Güçlendiriciler, enerji barı ve kombo çarpanlarıyla yüksek tempolu siber Tetris.',
        badge: 'GÜÇLENDİRMELİ',
      },
      classic: {
        name: 'KLASİK',
        desc: 'Saf beceri ve strateji. Güçlendirici olmadan geleneksel 3D blok deneyimi.',
        badge: 'SAF MOD',
      },
      sprint: {
        name: 'SPRINT 40',
        desc: 'Mümkün olan en kısa sürede 40 satır temizle. Her milisaniye önemli.',
        badge: 'ZAMAN YARIŞI',
      },
    },
    powerups: {
      title: 'SİBER GÜÇLENDİRİCİLER',
      ready: 'HAZIR',
      cost: '{cost} ENERJİ',
      bomb: {
        name: 'Siber Bomba',
        short: 'BOMBA',
        desc: '3x3x3 alanda hedeflenen blokları patlatarak yer açar.',
      },
      laser: {
        name: 'Orbital Lazer',
        short: 'LAZER',
        desc: 'En dolu yatay satırı tek atışta buharlaştırır.',
      },
      chrono: {
        name: 'Kronos Durağı',
        short: 'KRONOS',
        desc: 'Zamanı yavaşlatır ve düşme hızını geçici olarak düşürür.',
      },
      gravity: {
        name: 'Yerçekimi Çöküşü',
        short: 'ÇÖKÜŞ',
        desc: 'Havada kalan tüm blokları boşluksuz şekilde aşağı bastırır.',
      },
    },
    hud: {
      score: 'SKOR',
      highScore: 'REKOR',
      level: 'SEVİYE',
      lines: 'SATIR',
      combo: 'KOMBO',
      comboValue: '{count}x KOMBO',
      hold: 'TUTULAN',
      next: 'SONRAKİ',
      energy: 'ENERJİ',
      energyValue: '{value}%',
      chronoActive: 'KRONOS AKTİF',
      chronoRemaining: 'KRONOS {seconds}s',
      sprintTimer: 'SÜRE',
      targetLines: 'HEDEF SATIR',
      linesProgress: '{current} / {target}',
      speed: 'HIZ',
      tetris: 'TETRIS!',
      holdLabel: 'TUTULAN',
      nextLabel: 'SIRADAKİ',
    },
    countdown: {
      ready: 'HAZIRLAN',
      go: 'BAŞLA!',
    },
    pause: {
      paused: 'DURAKLATILDI',
      resume: 'DEVAM ET',
      restart: 'YENİDEN BAŞLAT',
      settings: 'AYARLAR',
      mainMenu: 'ANA MENÜ',
      autoPausedHint: 'Sekme arka plana alındığı için oyun otomatik duraklatıldı.',
      controlsTitle: 'KONTROLLER',
    },
    settings: {
      title: 'AYARLAR',
      graphics: 'GRAFİK',
      audio: 'SES',
      gameplay: 'OYNANIŞ',
      appearance: 'GÖRÜNÜM & DİL',
      quality: 'Grafik kalitesi',
      qualityOptions: {
        auto: 'Otomatik',
        low: 'Düşük',
        medium: 'Orta',
        high: 'Yüksek',
      },
      sound: 'Ses',
      masterVolume: 'Ana ses',
      bgmVolume: 'Müzik (BGM)',
      sfxVolume: 'Efektler (SFX)',
      mute: 'Sesi kapat',
      unmute: 'Sesi aç',
      haptics: 'Titreşim',
      cameraShake: 'Kamera sarsıntısı',
      ghostPiece: 'Hayalet parça',
      theme: 'Görsel tema',
      themes: {
        'cyber-neon': 'Siber Neon',
        'emerald-matrix': 'Zümrüt Matris',
        'solar-flare': 'Güneş Patlaması',
      },
      language: 'Dil',
      languages: {
        tr: 'Türkçe',
        en: 'English',
      },
      reset: 'Varsayılana sıfırla',
      resetDone: 'Ayarlar varsayılana döndü.',
      undo: 'GERİ AL',
      on: 'AÇIK',
      off: 'KAPALI',
      controlsGroup: 'KONTROLLER',
      das: 'Tekrar gecikmesi (DAS)',
      arr: 'Tekrar hızı (ARR)',
      ms: '{value} ms',
      rebindHint: 'Değiştirmek için bir tuşa tıkla, ardından yeni tuşa bas. İptal için Esc.',
      pressKey: 'TUŞA BAS…',
      resetKeys: 'Tuşları sıfırla',
    },
    leaderboard: {
      title: 'LİDERLİK TABLOSU',
      rank: 'SIRA',
      player: 'OYUNCU',
      score: 'SKOR',
      time: 'SÜRE',
      scoreOrTime: 'SKOR / SÜRE',
      level: 'SEVİYE',
      lines: 'SATIR',
      date: 'TARİH',
      namePlaceholder: 'Pilot adını gir…',
      submit: 'SKORU GÖNDER',
      submitted: 'Skor kaydedildi!',
      empty: 'Bu mod için henüz kayıtlı skor yok.',
      remoteBadge: 'ÇEVRİMİÇİ',
      localBadge: 'YEREL',
      clearLocal: 'Yerel kayıtları temizle',
      loading: 'Yükleniyor…',
      error: 'Bağlantı hatası, yerel önbellek gösteriliyor.',
      ghostTag: 'HEDEF',
      you: 'SEN',
    },
    achievements: {
      title: 'BAŞARIMLAR',
      toastHeader: 'BAŞARIM AÇILDI',
      unlocked: 'AÇILDI',
      locked: 'KİLİTLİ',
      progress: '{current} / {target}',
      summary: '{unlocked} / {total} açıldı',
      reset: 'Başarımları sıfırla',
      first_line: {
        title: 'İlk Kıvılcım',
        desc: 'İlk satırını başarıyla temizle.',
      },
      tetris_master: {
        title: 'Tetris Ustası',
        desc: 'Tek hamlede aynı anda 4 satır temizle.',
      },
      demolition_expert: {
        title: 'Yıkım Uzmanı',
        desc: 'Tek bir Siber Bomba ile en az 12 blok yok et.',
      },
      combo_king: {
        title: 'Kombo Kralı',
        desc: 'Ardışık 5x kombo zincirine ulaş.',
      },
      time_bender: {
        title: 'Zaman Bükücü',
        desc: 'Kronos Durağı güçlendiricisini etkinleştir.',
      },
      laser_surgeon: {
        title: 'Lazer Cerrahı',
        desc: 'Orbital Lazer ışınını ateşle.',
      },
      sprint_runner: {
        title: 'Siber Koşucu',
        desc: 'Sprint 40 modunu 2 dakikanın (120 sn) altında tamamla.',
      },
      cyber_legend: {
        title: 'Siber Efsane',
        desc: '15. seviyeye ulaşarak matrise hükmet.',
      },
    },
    end: {
      gameOver: 'OYUN BİTTİ',
      sprintWin: 'SPRINT TAMAMLANDI!',
      newRecord: 'YENİ REKOR!',
      playAgain: 'TEKRAR OYNA',
      finalScore: 'Son skor',
      finalTime: 'Tamamlama süresi',
      finalLevel: 'Ulaşılan seviye',
      finalLines: 'Temizlenen satır',
      saveScore: 'LİDERLİK TABLOSUNA KAYDET',
      personalBest: 'KİŞİSEL REKOR',
      rankLine: '#{rank}',
      saved: 'Kaydedildi · #{rank}',
      savedNoRank: 'Kaydedildi',
      saveError: 'Skor kaydedilemedi. Tekrar dene.',
      retry: 'TEKRAR DENE',
    },
    controls: {
      title: 'KONTROLLER',
      moveLeftRight: 'Sola / Sağa Hareket',
      softDrop: 'Yavaş Düşür',
      hardDrop: 'Anında Düşür',
      rotateCW: 'Saat Yönünde Döndür',
      rotateCCW: 'Ters Yönde Döndür',
      hold: 'Parçayı Tut / Değiştir',
      pause: 'Duraklat / Devam',
      powerup1: 'Güç 1: Siber Bomba',
      powerup2: 'Güç 2: Orbital Lazer',
      powerup3: 'Güç 3: Kronos Durağı',
      powerup4: 'Güç 4: Yerçekimi Çöküşü',
      cameraOrbit: 'Kamera Açısı (Sürükle)',
      cameraReset: 'Kamerayı Sıfırla',
    },
    actions: {
      moveLeft: 'Sola',
      moveRight: 'Sağa',
      softDrop: 'Yavaş düşür',
      hardDrop: 'Anında düşür',
      rotateCW: 'Saat yönünde döndür',
      rotateCCW: 'Ters yönde döndür',
      hold: 'Tut / değiştir',
      pause: 'Duraklat',
      mute: 'Sesi kapat / aç',
      bomb: 'Siber Bomba',
      laser: 'Orbital Lazer',
      chrono: 'Kronos Durağı',
      gravity: 'Yerçekimi Çöküşü',
    },
    confirm: {
      title: 'EMİN MİSİN?',
      restartBody: 'Mevcut oyun kaybolacak. Yeniden başlatılsın mı?',
      menuBody: 'Mevcut oyun kaybolacak. Ana menüye dönülsün mü?',
      confirm: 'EVET',
      cancel: 'VAZGEÇ',
    },
    tspin: {
      mini: 'T-SPIN MINI',
      full: 'T-SPIN',
      perfectClear: 'KUSURSUZ TEMİZLİK',
    },
    aria: {
      moveLeft: 'Sol',
      moveRight: 'Sağ',
      softDrop: 'İn',
      hardDrop: 'Bırak',
      hold: 'Tut',
      rotate: 'Döndür',
      pause: 'Duraklat',
      close: 'Kapat',
      playerName: 'Pilot adı',
      masterVolume: 'Ana ses',
      bgmVolume: 'Müzik (BGM)',
      sfxVolume: 'Efektler (SFX)',
      mute: 'Sesi kapat',
      unmute: 'Sesi aç',
      language: 'Dil',
    },
    touch: {
      left: 'SOL',
      right: 'SAĞ',
      down: 'İN',
      drop: 'BIRAK',
      rotateCW: 'DÖNDÜR ↻',
      rotateCCW: 'DÖNDÜR ↺',
      hold: 'TUT',
      pause: 'DURAKLAT',
      bomb: 'BOMBA',
      laser: 'LAZER',
      chrono: 'KRONOS',
      gravity: 'ÇÖKÜŞ',
    },
  },

  en: {
    app: {
      title: 'NEON 3D CYBER-TETRIS',
      subtitle: 'ULTIMATE OVERDRIVE EDITION',
      tagline: 'Three-dimensional Tetris in neon.',
      version: 'v1.1.1 OVERDRIVE',
    },
    menu: {
      play: 'PLAY',
      selectMode: 'SELECT MODE',
      start: 'LAUNCH',
      leaderboard: 'LEADERBOARD',
      achievements: 'ACHIEVEMENTS',
      settings: 'SETTINGS',
      controls: 'CONTROLS',
      back: 'BACK',
      close: 'CLOSE',
    },
    modes: {
      overdrive: {
        name: 'OVERDRIVE',
        desc: 'High-octane cyber Tetris with power-ups, energy bar, and combo multipliers.',
        badge: 'POWER-UPS',
      },
      classic: {
        name: 'CLASSIC',
        desc: 'Pure skill and strategy. Traditional 3D block stacking without power-ups.',
        badge: 'PURE',
      },
      sprint: {
        name: 'SPRINT 40',
        desc: 'Clear 40 lines as fast as possible. Every millisecond counts.',
        badge: 'TIME ATTACK',
      },
    },
    powerups: {
      title: 'CYBER POWER-UPS',
      ready: 'READY',
      cost: '{cost} ENERGY',
      bomb: {
        name: 'Cyber Bomb',
        short: 'BOMB',
        desc: 'Detonates a 3x3x3 blast to clear surrounding blocks.',
      },
      laser: {
        name: 'Orbital Laser',
        short: 'LASER',
        desc: 'Vaporizes the fullest horizontal line in a single beam.',
      },
      chrono: {
        name: 'Chrono Stasis',
        short: 'CHRONO',
        desc: 'Slows down time and temporarily reduces drop speed.',
      },
      gravity: {
        name: 'Gravity Crush',
        short: 'GRAVITY',
        desc: 'Collapses all floating blocks downward to seal gaps.',
      },
    },
    hud: {
      score: 'SCORE',
      highScore: 'BEST',
      level: 'LEVEL',
      lines: 'LINES',
      combo: 'COMBO',
      comboValue: '{count}x COMBO',
      hold: 'HOLD',
      next: 'NEXT',
      energy: 'ENERGY',
      energyValue: '{value}%',
      chronoActive: 'CHRONO ACTIVE',
      chronoRemaining: 'CHRONO {seconds}s',
      sprintTimer: 'TIME',
      targetLines: 'TARGET LINES',
      linesProgress: '{current} / {target}',
      speed: 'SPEED',
      tetris: 'TETRIS!',
      holdLabel: 'HOLD',
      nextLabel: 'NEXT',
    },
    countdown: {
      ready: 'GET READY',
      go: 'GO!',
    },
    pause: {
      paused: 'PAUSED',
      resume: 'RESUME',
      restart: 'RESTART',
      settings: 'SETTINGS',
      mainMenu: 'MAIN MENU',
      autoPausedHint: 'Game paused automatically because the tab lost focus.',
      controlsTitle: 'CONTROLS',
    },
    settings: {
      title: 'SETTINGS',
      graphics: 'GRAPHICS',
      audio: 'AUDIO',
      gameplay: 'GAMEPLAY',
      appearance: 'APPEARANCE & LANGUAGE',
      quality: 'Graphics quality',
      qualityOptions: {
        auto: 'Auto',
        low: 'Low',
        medium: 'Medium',
        high: 'High',
      },
      sound: 'Sound',
      masterVolume: 'Master volume',
      bgmVolume: 'Music (BGM)',
      sfxVolume: 'Effects (SFX)',
      mute: 'Mute',
      unmute: 'Unmute',
      haptics: 'Vibration',
      cameraShake: 'Camera shake',
      ghostPiece: 'Ghost piece',
      theme: 'Visual theme',
      themes: {
        'cyber-neon': 'Cyber Neon',
        'emerald-matrix': 'Emerald Matrix',
        'solar-flare': 'Solar Flare',
      },
      language: 'Language',
      languages: {
        tr: 'Türkçe',
        en: 'English',
      },
      reset: 'Reset to defaults',
      resetDone: 'Settings restored to defaults.',
      undo: 'UNDO',
      on: 'ON',
      off: 'OFF',
      controlsGroup: 'CONTROLS',
      das: 'Repeat delay (DAS)',
      arr: 'Repeat rate (ARR)',
      ms: '{value} ms',
      rebindHint: 'Click a key to change it, then press the new key. Esc cancels.',
      pressKey: 'PRESS A KEY…',
      resetKeys: 'Reset keys',
    },
    leaderboard: {
      title: 'LEADERBOARD',
      rank: 'RANK',
      player: 'PLAYER',
      score: 'SCORE',
      time: 'TIME',
      scoreOrTime: 'SCORE / TIME',
      level: 'LEVEL',
      lines: 'LINES',
      date: 'DATE',
      namePlaceholder: 'Enter pilot callsign…',
      submit: 'SUBMIT SCORE',
      submitted: 'Score recorded!',
      empty: 'No scores recorded for this mode yet.',
      remoteBadge: 'ONLINE',
      localBadge: 'LOCAL',
      clearLocal: 'Clear local scores',
      loading: 'Loading…',
      error: 'Connection unavailable, showing cached scores.',
      ghostTag: 'TARGET',
      you: 'YOU',
    },
    achievements: {
      title: 'ACHIEVEMENTS',
      toastHeader: 'ACHIEVEMENT UNLOCKED',
      unlocked: 'UNLOCKED',
      locked: 'LOCKED',
      progress: '{current} / {target}',
      summary: '{unlocked} / {total} unlocked',
      reset: 'Reset achievements',
      first_line: {
        title: 'First Spark',
        desc: 'Clear your very first line.',
      },
      tetris_master: {
        title: 'Tetris Master',
        desc: 'Clear 4 lines simultaneously in a single drop.',
      },
      demolition_expert: {
        title: 'Demolition Expert',
        desc: 'Destroy 12 or more blocks with a single Cyber Bomb.',
      },
      combo_king: {
        title: 'Combo King',
        desc: 'Reach a 5x consecutive line-clear combo.',
      },
      time_bender: {
        title: 'Time Bender',
        desc: 'Activate Chrono Stasis.',
      },
      laser_surgeon: {
        title: 'Laser Surgeon',
        desc: 'Fire the Orbital Laser.',
      },
      sprint_runner: {
        title: 'Cyber Sprinter',
        desc: 'Finish Sprint 40 lines under 120 seconds.',
      },
      cyber_legend: {
        title: 'Cyber Legend',
        desc: 'Reach Level 15 and dominate the matrix.',
      },
    },
    end: {
      gameOver: 'GAME OVER',
      sprintWin: 'SPRINT COMPLETE!',
      newRecord: 'NEW RECORD!',
      playAgain: 'PLAY AGAIN',
      finalScore: 'Final score',
      finalTime: 'Completion time',
      finalLevel: 'Level reached',
      finalLines: 'Lines cleared',
      saveScore: 'SAVE TO LEADERBOARD',
      personalBest: 'PERSONAL BEST',
      rankLine: '#{rank}',
      saved: 'Saved · #{rank}',
      savedNoRank: 'Saved',
      saveError: 'Could not save the score. Try again.',
      retry: 'RETRY',
    },
    controls: {
      title: 'CONTROLS',
      moveLeftRight: 'Move Left / Right',
      softDrop: 'Soft Drop',
      hardDrop: 'Hard Drop',
      rotateCW: 'Rotate Clockwise',
      rotateCCW: 'Rotate Counterclockwise',
      hold: 'Hold / Swap Piece',
      pause: 'Pause / Resume',
      powerup1: 'Power 1: Cyber Bomb',
      powerup2: 'Power 2: Orbital Laser',
      powerup3: 'Power 3: Chrono Stasis',
      powerup4: 'Power 4: Gravity Crush',
      cameraOrbit: 'Orbit Camera (Drag)',
      cameraReset: 'Reset Camera',
    },
    actions: {
      moveLeft: 'Move left',
      moveRight: 'Move right',
      softDrop: 'Soft drop',
      hardDrop: 'Hard drop',
      rotateCW: 'Rotate clockwise',
      rotateCCW: 'Rotate counter-clockwise',
      hold: 'Hold / swap',
      pause: 'Pause',
      mute: 'Mute / unmute',
      bomb: 'Cyber Bomb',
      laser: 'Orbital Laser',
      chrono: 'Chrono Stasis',
      gravity: 'Gravity Crush',
    },
    confirm: {
      title: 'ARE YOU SURE?',
      restartBody: 'Your current run will be lost. Restart?',
      menuBody: 'Your current run will be lost. Return to the main menu?',
      confirm: 'YES',
      cancel: 'CANCEL',
    },
    tspin: {
      mini: 'T-SPIN MINI',
      full: 'T-SPIN',
      perfectClear: 'PERFECT CLEAR',
    },
    aria: {
      moveLeft: 'Left',
      moveRight: 'Right',
      softDrop: 'Down',
      hardDrop: 'Drop',
      hold: 'Hold',
      rotate: 'Rotate',
      pause: 'Pause',
      close: 'Close',
      playerName: 'Pilot name',
      masterVolume: 'Master volume',
      bgmVolume: 'Music (BGM)',
      sfxVolume: 'Effects (SFX)',
      mute: 'Mute',
      unmute: 'Unmute',
      language: 'Language',
    },
    touch: {
      left: 'LEFT',
      right: 'RIGHT',
      down: 'DOWN',
      drop: 'DROP',
      rotateCW: 'ROT ↻',
      rotateCCW: 'ROT ↺',
      hold: 'HOLD',
      pause: 'PAUSE',
      bomb: 'BOMB',
      laser: 'LASER',
      chrono: 'CHRONO',
      gravity: 'GRAVITY',
    },
  },
};

function resolveKey(obj, key) {
  if (!obj || typeof key !== 'string') return undefined;
  if (Object.prototype.hasOwnProperty.call(obj, key)) {
    return obj[key];
  }
  const parts = key.split('.');
  let current = obj;
  for (let i = 0; i < parts.length; i += 1) {
    if (current == null || typeof current !== 'object') return undefined;
    current = current[parts[i]];
  }
  return typeof current === 'string' ? current : undefined;
}

/**
 * Translate a key for the given language with optional `{var}` interpolation.
 * Falls back to English ('en') if missing in the requested language, then returns key.
 *
 * @param {string} lang - Language code ('tr' | 'en').
 * @param {string} key - Dot-delimited or direct translation key.
 * @param {Record<string, string|number>} [vars={}] - Interpolation variables.
 * @returns {string}
 */
export function t(lang, key, vars = {}) {
  const primary = TRANSLATIONS[lang] || TRANSLATIONS.en;
  let template = resolveKey(primary, key);

  if (template === undefined) {
    template = resolveKey(TRANSLATIONS.en, key);
  }
  if (template === undefined) {
    template = resolveKey(TRANSLATIONS.tr, key);
  }
  if (typeof template !== 'string') {
    return String(key);
  }

  if (!vars || typeof vars !== 'object') {
    return template;
  }

  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, varName) => {
    const val = vars[varName];
    return val !== undefined && val !== null ? String(val) : match;
  });
}

export default TRANSLATIONS;
