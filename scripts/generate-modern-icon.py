import os
import subprocess

# macOS требует иконку 512x512 или 1024x1024 для electron-builder,
# при этом сохраняем отступы (воздух вокруг squircle), чтобы иконка не была огромной.

svg_content = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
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
    <filter id="dockShadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="16" stdDeviation="16" flood-color="#000000" flood-opacity="0.45"/>
    </filter>
  </defs>

  <!-- Холст 512x512: squircle имеет отступы по ~52px с каждой стороны (занимает ~80% холста) -->
  <g filter="url(#dockShadow)" transform="translate(52, 44) scale(0.796875)">
    <!-- Закругленный фон в стиле macOS Big Sur / Sonoma / Sequoia -->
    <rect width="512" height="512" rx="112" ry="112" fill="#0b0d14"/>
    
    <!-- Тонкая стильная рамка с градиентом -->
    <rect x="12" y="12" width="488" height="488" rx="100" ry="100" fill="none" stroke="url(#brandGrad)" stroke-width="5" opacity="0.35"/>

    <!-- Фоновое мягкое свечение по центру -->
    <circle cx="256" cy="256" r="150" fill="url(#brandGrad)" opacity="0.16" filter="blur(35px)"/>

    <!-- Центральный символ (Буква H со стилизованным Play) -->
    <g transform="translate(20, 20)">
      <!-- Левая вертикальная стойка H -->
      <rect x="152" y="144" width="44" height="224" rx="22" ry="22" fill="url(#brandGrad)"/>
      <!-- Правая вертикальная стойка H -->
      <rect x="316" y="144" width="44" height="224" rx="22" ry="22" fill="url(#brandGrad)"/>
      <!-- Центральная перемычка H (наклонная стрелка плеера) -->
      <path d="M 196 240 L 316 208 L 316 248 L 196 280 Z" fill="url(#brandGrad)"/>
    </g>

    <!-- Верхний блик (Glassmorphism) -->
    <path d="M 112 12 C 180 12 332 12 400 12 C 456 12 500 56 500 112 C 500 144 500 200 500 256 C 300 224 212 224 12 256 C 12 200 12 144 12 112 C 12 56 56 12 112 12 Z" fill="url(#glassGrad)" />
  </g>
</svg>
'''

os.makedirs('assets', exist_ok=True)
svg_path = 'assets/icon.svg'
png_path = 'assets/icon.png'

with open(svg_path, 'w', encoding='utf-8') as f:
    f.write(svg_content)

print(f"Saved 512x512 macOS-style {svg_path}")

cmd = ['rsvg-convert', '-w', '512', '-h', '512', svg_path, '-o', png_path]
res = subprocess.run(cmd, capture_output=True, text=True)
if res.returncode == 0:
    print(f"Successfully rendered 512x512 {png_path}")
else:
    print(f"rsvg-convert failed: {res.stderr}")
