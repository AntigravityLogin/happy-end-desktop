import os
import subprocess

# Согласно правилам macOS HIG:
# - Холст прозрачный (hasAlpha: yes).
# - Сам значок (squircle с закругленными углами и тенью) рисуется по центру холста с отступами (например, внутри 1024x1024),
#   а внешние поля оставляются абсолютно прозрачными, чтобы macOS корректно отображала иконку в Dock и Finder.

svg_content = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <!-- Фирменный градиент HappyEnd -->
    <linearGradient id="brandGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#6366f1" />
      <stop offset="50%" stop-color="#a855f7" />
      <stop offset="100%" stop-color="#ec4899" />
    </linearGradient>

    <!-- Тонкий внутренний градиент подсветки (Glassmorphism) -->
    <linearGradient id="glassGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.25" />
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0.0" />
    </linearGradient>

    <!-- Реалистичная тень macOS Dock для squircle -->
    <filter id="macDockShadow" x="-25%" y="-25%" width="150%" height="150%">
      <feDropShadow dx="0" dy="28" stdDeviation="32" flood-color="#000000" flood-opacity="0.55"/>
    </filter>
  </defs>

  <!-- Полностью прозрачный фон холста (пустота вокруг иконки) -->
  <rect width="1024" height="1024" fill="none" opacity="0"/>

  <!-- Контейнер иконки с отступами (занимает ~824px по центру холста, оставляя прозрачные поля для тени и Dock) -->
  <g filter="url(#macDockShadow)" transform="translate(100, 88) scale(0.8046875)">
    <!-- Закругленный базовый квадрат в стиле macOS (squircle) с темным фоном приложения -->
    <rect width="1024" height="1024" rx="224" ry="224" fill="#0b0d14"/>
    
    <!-- Тонкая стильная рамка с градиентом -->
    <rect x="24" y="24" width="976" height="976" rx="200" ry="200" fill="none" stroke="url(#brandGrad)" stroke-width="10" opacity="0.35"/>

    <!-- Фоновое мягкое свечение по центру -->
    <circle cx="512" cy="512" r="300" fill="url(#brandGrad)" opacity="0.16" filter="blur(70px)"/>

    <!-- Центральный символ (Буква H со стилизованным Play) -->
    <g transform="translate(40, 40)">
      <!-- Левая вертикальная стойка H -->
      <rect x="304" y="288" width="88" height="448" rx="44" ry="44" fill="url(#brandGrad)"/>
      <!-- Правая вертикальная стойка H -->
      <rect x="632" y="288" width="88" height="448" rx="44" ry="44" fill="url(#brandGrad)"/>
      <!-- Центральная перемычка H (наклонная стрелка плеера) -->
      <path d="M 392 480 L 632 416 L 632 496 L 392 560 Z" fill="url(#brandGrad)"/>
    </g>

    <!-- Верхний блик (Glassmorphism) -->
    <path d="M 224 24 C 360 24 664 24 800 24 C 912 24 1000 112 1000 224 C 1000 288 1000 400 1000 512 C 600 448 424 448 24 512 C 24 400 24 288 24 224 C 24 112 112 24 224 24 Z" fill="url(#glassGrad)" />
  </g>
</svg>
'''

os.makedirs('assets', exist_ok=True)
svg_path = 'assets/icon-1024.svg'
png_1024_path = 'assets/icon-1024.png'
png_standard_path = 'assets/icon.png'

with open(svg_path, 'w', encoding='utf-8') as f:
    f.write(svg_content)

print(f"Saved transparent macOS {svg_path}")

# Конвертируем в 1024x1024 PNG с сохранением прозрачности (Alpha-канал)
cmd_1024 = ['rsvg-convert', '-w', '1024', '-h', '1024', svg_path, '-o', png_1024_path]
res1 = subprocess.run(cmd_1024, capture_output=True, text=True)

# Конвертируем в 512x512 PNG с прозрачностью для electron-builder
cmd_512 = ['rsvg-convert', '-w', '512', '-h', '512', svg_path, '-o', png_standard_path]
res2 = subprocess.run(cmd_512, capture_output=True, text=True)

if res1.returncode == 0 and res2.returncode == 0:
    print("Successfully generated transparent macOS icon-1024.png and icon.png!")
else:
    print(f"Error rendering icons: {res1.stderr} | {res2.stderr}")
