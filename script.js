/* ==========================================================================
   Lógica e Interactividad del Libro Romántico
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  
  // --- Elementos del DOM ---
  const book = document.getElementById('book');
  const leaves = Array.from(document.querySelectorAll('.leaf'));
  const btnPrev = document.getElementById('btn-prev');
  const btnNext = document.getElementById('btn-next');
  const progressBar = document.getElementById('page-progress');
  const btnOpen = document.getElementById('btn-open-book');
  const btnClose = document.getElementById('btn-close-book');
  const audioToggle = document.getElementById('audio-toggle');
  const controls = document.getElementById('controls');
  const tip = document.querySelector('.interaction-tip');
  const canvas = document.getElementById('particles-canvas');

  // --- Estados de la Aplicación ---
  const totalLeaves = leaves.length; // 6 hojas en total
  let currentFlipped = 0; // Cantidad de hojas volteadas
  let isOpen = false;
  let isMuted = false;
  audioToggle.classList.remove("muted");
  let isTransitioning = false; // Bloquear clics múltiples durante giros
  let audioCtx = null;

  // ==========================================================================
  // Sistema de Música de Fondo
  // ==========================================================================
  const BGM = {
    audio: null,
    isReady: false,
    hasStarted: false,
    introFinished: false,
    targetVolume: 0.25,  // Volumen objetivo (25%)
    fadeDuration: 4000,  // Fade in de 4 segundos
    fadeInterval: null,

    /** Precarga el archivo de audio sin bloquearlo */
    init() {
      this.audio = new Audio();
      this.audio.src = 'assets/audio/musica.mp3';
      this.audio.loop = true;
      this.audio.volume = 0;
      this.audio.preload = 'auto';
this.audio.load();
      this.audio.addEventListener('canplaythrough', () => {
        this.isReady = true;
        if (this.introFinished && !this.hasStarted) {
          this.tryPlay();
        }
      }, { once: true });

      this.audio.addEventListener('error', () => {
        console.warn('BGM: No se pudo cargar assets/audio/musica.mp3');
      });
    },

    /** Señal de que la introducción cinematográfica ha terminado */
    onIntroComplete() {
      this.introFinished = true;
      if (this.isReady && !this.hasStarted) {
        this.tryPlay();
      }
    },

    /** Intenta reproducir; si el navegador bloquea, espera interacción */
    tryPlay() {
      if (this.hasStarted || !this.audio) return;

      const playPromise = this.audio.play();
      if (playPromise !== undefined) {
        playPromise.then(() => {
          this.hasStarted = true;
          this.fadeIn();
          this._removeInteractionListeners();
        }).catch(() => {
          this._addInteractionListeners();
        });
      }
    },

    /** Fade in suave desde 0 hasta targetVolume */
    fadeIn() {
      if (this.fadeInterval) clearInterval(this.fadeInterval);

      const steps = 80;
      const stepTime = this.fadeDuration / steps;
      let currentStep = 0;

      this.audio.volume = 0;

      this.fadeInterval = setInterval(() => {
        currentStep++;
        const progress = currentStep / steps;
        const easedProgress = progress * progress;
        this.audio.volume = Math.min(this.targetVolume * easedProgress, this.targetVolume);

        if (currentStep >= steps) {
          this.audio.volume = this.targetVolume;
          clearInterval(this.fadeInterval);
          this.fadeInterval = null;
        }
      }, stepTime);
    },

    /** Silencia o restaura la música */
    setMuted(muted) {
      if (!this.audio) return;
      if (muted) {
        this.audio.volume = 0;
        if (this.fadeInterval) {
          clearInterval(this.fadeInterval);
          this.fadeInterval = null;
        }
      } else {
        if (!this.hasStarted && this.introFinished) {
          this.tryPlay();
        } else if (this.hasStarted) {
          const steps = 15;
          const stepTime = 20;
          const volumeStep = this.targetVolume / steps;
          let currentStep = 0;
          if (this.fadeInterval) clearInterval(this.fadeInterval);
          this.fadeInterval = setInterval(() => {
            currentStep++;
            this.audio.volume = Math.min(volumeStep * currentStep, this.targetVolume);
            if (currentStep >= steps) {
              clearInterval(this.fadeInterval);
              this.fadeInterval = null;
            }
          }, stepTime);
        }
      }
    },

    _interactionHandler: null,

    _addInteractionListeners() {
      if (this._interactionHandler) return;
      this._interactionHandler = () => {
        if (!this.hasStarted && this.introFinished && this.isReady) {
          this.tryPlay();
        }
      };
      document.addEventListener('click', this._interactionHandler, { passive: true });
      document.addEventListener('touchstart', this._interactionHandler, { passive: true });
      document.addEventListener('keydown', this._interactionHandler, { passive: true });
    },

    _removeInteractionListeners() {
      if (this._interactionHandler) {
        document.removeEventListener('click', this._interactionHandler);
        document.removeEventListener('touchstart', this._interactionHandler);
        document.removeEventListener('keydown', this._interactionHandler);
        this._interactionHandler = null;
      }
    }
  };

  // Inicializar precarga del audio
  BGM.init();

  // --- Inicialización y Z-Indices ---
  function initBook() {
    updateBookState(false); // Sincroniza estados sin transiciones rápidas
    resizeBook();
    window.addEventListener('resize', resizeBook);
    
    // Bloquear interacción durante la introducción cinematográfica
    const viewportWrapper = document.querySelector('.viewport-wrapper');
    if (viewportWrapper) {
      viewportWrapper.style.pointerEvents = 'none';
    }

    // Detectar el fin de la animación de emergencia del libro (emerge-book)
    // en lugar de usar un temporizador fijo
    let introResolved = false;

    function onIntroFinished() {
      if (introResolved) return;
      introResolved = true;

      // Desbloquear interacción
      if (viewportWrapper) {
        viewportWrapper.style.pointerEvents = 'auto';
      }

      // Remover el curtain del DOM para optimizar
      const curtain = document.getElementById('intro-curtain');
      if (curtain) {
        curtain.remove();
      }

      // Señalar al sistema de música que la intro ha terminado
      BGM.onIntroComplete();
    }

    // Escuchar el evento animationend en el contenedor del libro
    const bookContainer = document.querySelector('.book-container');
    if (bookContainer) {
      bookContainer.addEventListener('animationend', function handler(e) {
        // Solo reaccionar a la animación emerge-book (no a otras posibles)
        if (e.animationName === 'emerge-book') {
          bookContainer.removeEventListener('animationend', handler);
          onIntroFinished();
        }
      });
    }

    // Fallback de seguridad: si animationend no se dispara (ej. tab inactivo),
    // detectar por transitionend o desbloquear tras un margen generoso
    setTimeout(() => {
      if (!introResolved) {
        onIntroFinished();
      }
    }, 10000);
    
    // Activa la animación suave de la tipografía en la primera hoja (Portada)
    leaves[0].classList.add('active');
  }

  // --- Control de Estados y Stacking 3D ---
  function updateBookState(animate = true) {
    if (currentFlipped > 0) {
      isOpen = true;
      book.classList.add('open');
      controls.classList.add('visible');
      tip.classList.add('visible');
    } else {
      isOpen = false;
      book.classList.remove('open');
      controls.classList.remove('visible');
      tip.classList.remove('visible');
    }

    leaves.forEach((leaf, idx) => {
      const leafIndex = idx + 1; // 1-indexed para la lógica

      // Resetear clases de animación activa
      leaf.classList.remove('active', 'flipped-active');

      if (leafIndex <= currentFlipped) {
        // Hojas que deben estar volteadas (lado izquierdo)
        leaf.classList.add('flipped');
        
        // La hoja superior del bloque izquierdo muestra su reverso activo
        if (leafIndex === currentFlipped && isOpen && currentFlipped < totalLeaves) {
          leaf.classList.add('flipped-active');
        }
      } else {
        // Hojas que deben estar desdobladas (lado derecho)
        leaf.classList.remove('flipped');
        
        // La hoja superior del bloque derecho muestra su anverso activo
        if (leafIndex === currentFlipped + 1 && isOpen) {
          leaf.classList.add('active');
        }
      }

      // Si el libro está cerrado y mostramos la portada (Leaf 1 Front)
      if (currentFlipped === 0 && leafIndex === 1) {
        leaf.classList.add('active');
      }
      
      // Si el libro está cerrado por detrás (Back Cover)
      if (currentFlipped === totalLeaves && leafIndex === totalLeaves) {
        leaf.classList.add('flipped-active');
      }

      // Lógica de Z-Indices Estáticos
      if (leafIndex <= currentFlipped) {
        // Stack izquierdo: Más alto índice, más arriba
        leaf.style.zIndex = leafIndex;
      } else {
        // Stack derecho: Más bajo índice, más arriba
        leaf.style.zIndex = totalLeaves - leafIndex + 1;
      }
    });

    // Actualización de la Barra de Progreso
    const progressPercent = (currentFlipped / totalLeaves) * 100;
    progressBar.style.width = `${progressPercent}%`;
  }

  // --- Manejo del Paso de Página ---
  function turnPage(direction) {
    if (isTransitioning) return;

    if (direction === 'next' && currentFlipped < totalLeaves) {
      isTransitioning = true;
      const leafToFlip = leaves[currentFlipped];
      
      // Sonido de página
      playPageTurnSound();
      
      // Disparo de destellos mágicos en la transición
      createMagicBurst(direction);

      // Colocar la página que gira en un z-index altísimo
      leafToFlip.style.zIndex = 50;
      leafToFlip.classList.add('flipped', 'flipping');
      
      currentFlipped++;
      
      setTimeout(() => {
        leafToFlip.classList.remove('flipping');
        updateBookState();
        isTransitioning = false;
      }, 1000); // Coincide con la duración del CSS (1.2s amortiguado)

    } else if (direction === 'prev' && currentFlipped > 0) {
      isTransitioning = true;
      currentFlipped--;
      const leafToUnflip = leaves[currentFlipped];

      // Sonido de página
      playPageTurnSound();
      
      // Disparo de destellos mágicos
      createMagicBurst(direction);

      leafToUnflip.style.zIndex = 50;
      leafToUnflip.classList.add('flipping');
      leafToUnflip.classList.remove('flipped');

      setTimeout(() => {
        leafToUnflip.classList.remove('flipping');
        updateBookState();
        isTransitioning = false;
      }, 1000);
    }
  }

  // --- Escalado Responsivo Dinámico ---
  function resizeBook() {
    const viewportWrapper = document.querySelector('.viewport-wrapper');
    const bookWidth = 860; // Ancho base de diseño con márgenes
    const bookHeight = 660; // Alto base con controles y márgenes

    const windowWidth = window.innerWidth;
    const windowHeight = window.innerHeight;

    // Calcular factor de escala para encajar en pantalla
    const scaleX = windowWidth / bookWidth;
    const scaleY = windowHeight / bookHeight;
    
    // Tomamos la menor escala para asegurar que no se corte vertical ni horizontalmente
    let scale = Math.min(scaleX, scaleY);
    
    // Limitar la escala máxima para mantener legibilidad y nitidez
    scale = Math.min(scale, 1.05);

    viewportWrapper.style.transform = `scale(${scale})`;
  }

  // --- Sintetizador del Sonido de Página (Web Audio API) ---
  function playPageTurnSound() {
    if (isMuted) return;

    try {
      if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      }

      if (audioCtx.state === 'suspended') {
        audioCtx.resume();
      }

      const sampleRate = audioCtx.sampleRate;
      const duration = 0.55; // Duración del sonido
      const bufferSize = sampleRate * duration;
      const buffer = audioCtx.createBuffer(1, bufferSize, sampleRate);
      const data = buffer.getChannelData(0);

      // 1. Generar ruido blanco para simular la fricción del papel
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      const noiseSource = audioCtx.createBufferSource();
      noiseSource.buffer = buffer;

      // 2. Filtro paso banda con barrido de frecuencia (simula deslizamiento)
      const filter = audioCtx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 2.0;

      // Frecuencia inicial alta bajando rápidamente
      filter.frequency.setValueAtTime(1400, audioCtx.currentTime);
      filter.frequency.exponentialRampToValueAtTime(350, audioCtx.currentTime + 0.45);

      // 3. Envoltura de volumen (Ataque corto y decaimiento suave)
      const gainNode = audioCtx.createGain();
      gainNode.gain.setValueAtTime(0.001, audioCtx.currentTime);
      gainNode.gain.linearRampToValueAtTime(0.06, audioCtx.currentTime + 0.08); // Pico
      gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);

      // Conexión
      noiseSource.connect(filter);
      filter.connect(gainNode);
      gainNode.connect(audioCtx.destination);

      noiseSource.start();
      noiseSource.stop(audioCtx.currentTime + duration);
    } catch (e) {
      console.warn("Audio Context bloqueado o no soportado por el navegador.", e);
    }
  }

  // --- Listeners de Eventos ---

  // Botones flotantes e interacción de portada
  btnOpen.addEventListener('click', (e) => {
    e.stopPropagation();
    turnPage('next');
  });

  btnClose.addEventListener('click', (e) => {
    e.stopPropagation();
    // Cerrar el libro rápidamente volteando todas las hojas hacia atrás
    if (isTransitioning) return;
    isTransitioning = true;
    
    let delay = 0;
    for (let i = currentFlipped - 1; i >= 0; i--) {
      setTimeout(() => {
        currentFlipped = i + 1;
        turnPage('prev');
      }, delay);
      delay += 180; // Volteo escalonado estético
    }
    
    setTimeout(() => {
      currentFlipped = 0;
      updateBookState();
      isTransitioning = false;
    }, delay + 600);
  });

  btnPrev.addEventListener('click', () => turnPage('prev'));
  btnNext.addEventListener('click', () => turnPage('next'));

  // Navegación por teclas
  document.addEventListener('keydown', (e) => {
    if (!isOpen) return;
    if (e.key === 'ArrowRight') {
      turnPage('next');
    } else if (e.key === 'ArrowLeft') {
      turnPage('prev');
    }
  });

  // Permitir clics en las páginas mismas (Bordes laterales)
  leaves.forEach((leaf) => {
    leaf.addEventListener('click', (e) => {
      // Evitar que el clic en botones interfiera
      if (e.target.closest('button')) return;
      
      const rect = leaf.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      
      // Si el clic es en la mitad derecha de la hoja derecha o izquierda
      if (clickX > rect.width / 2) {
        if (!leaf.classList.contains('flipped')) {
          turnPage('next');
        }
      } else {
        if (leaf.classList.contains('flipped')) {
          turnPage('prev');
        }
      }
    });
  });

  // Gestos Táctiles (Swipe) para Móviles
  let touchStartX = 0;
  let touchEndX = 0;

  document.addEventListener('touchstart', (e) => {
    touchStartX = e.changedTouches[0].screenX;
  }, { passive: true });

  document.addEventListener('touchend', (e) => {
    touchEndX = e.changedTouches[0].screenX;
    handleSwipe();
  }, { passive: true });

  function handleSwipe() {
    const swipeDistance = touchEndX - touchStartX;
    const swipeThreshold = 50; // Pixeles mínimos para considerar swipe

    if (Math.abs(swipeDistance) > swipeThreshold) {
      if (swipeDistance < 0) {
        // Deslizar izquierda -> Avanzar página
        turnPage('next');
      } else {
        // Deslizar derecha -> Retroceder página
        turnPage('prev');
      }
    }
  }

  // Activar/desactivar Audio (sonido de página Y música de fondo)
  audioToggle.addEventListener('click', () => {
    isMuted = !isMuted;
    audioToggle.classList.toggle('muted', isMuted);
    
    // Inicializar audio context en la interacción
    if (!isMuted && !audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }

    // Sincronizar música de fondo con el estado de mute
    BGM.setMuted(isMuted);
  });

  // ==========================================================================
  // Motor de Partículas Mágicas y Destellos (HTML5 Canvas)
  // ==========================================================================
  const ctx = canvas.getContext('2d');
  let particles = [];

  function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);

  class Particle {
    constructor(x, y, type = 'star') {
      this.x = x || Math.random() * canvas.width;
      this.y = y || Math.random() * canvas.height + 20;
      this.type = type; // 'star', 'sparkle', 'petal'
      this.size = Math.random() * 2 + 1;
      this.speedX = Math.random() * 0.4 - 0.2;
      this.speedY = -(Math.random() * 0.6 + 0.2); // Flotan suavemente hacia arriba
      this.life = Math.random() * 100 + 100;
      this.maxLife = this.life;
      this.opacity = Math.random() * 0.5 + 0.2;
      this.color = this.getRandomColor();
      this.angle = Math.random() * Math.PI * 2;
      this.spin = Math.random() * 0.02 - 0.01;
    }

    getRandomColor() {
      // Paleta dorada y rosa suave
      const goldColors = [
        'rgba(255, 245, 209, opacity)', // Oro claro
        'rgba(212, 175, 55, opacity)',  // Oro medio
        'rgba(184, 151, 117, opacity)', // Oro rosa
        'rgba(255, 218, 224, opacity)'  // Rosa pálido
      ];
      return goldColors[Math.floor(Math.random() * goldColors.length)];
    }

    update() {
      this.x += this.speedX;
      this.y += this.speedY;
      this.life--;
      this.angle += this.spin;
      
      // Opacidad disminuye con la vida
      this.opacity = Math.max(0, (this.life / this.maxLife) * 0.7);

      // Si salen de la pantalla por arriba, reaparecen abajo
      if (this.y < -10) {
        this.y = canvas.height + 10;
        this.life = this.maxLife;
      }
    }

    draw() {
      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.rotate(this.angle);
      
      const finalColor = this.color.replace('opacity', this.opacity);
      ctx.fillStyle = finalColor;
      ctx.shadowBlur = 8;
      ctx.shadowColor = 'rgba(212, 175, 55, 0.4)';

      if (this.type === 'star') {
        // Estrella de 4 puntas
        ctx.beginPath();
        for (let i = 0; i < 4; i++) {
          ctx.lineTo(0, -this.size * 2);
          ctx.rotate(Math.PI / 2);
        }
        ctx.closePath();
        ctx.fill();
      } else if (this.type === 'sparkle') {
        // Destello simple redondo
        ctx.beginPath();
        ctx.arc(0, 0, this.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (this.type === 'petal') {
        // Pétalo estilizado minimalista
        ctx.beginPath();
        ctx.moveTo(0, -this.size * 1.5);
        ctx.quadraticCurveTo(this.size, 0, 0, this.size * 1.5);
        ctx.quadraticCurveTo(-this.size, 0, 0, -this.size * 1.5);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();
    }
  }

  // Inicializar partículas de fondo
  const totalParticles = 65;
  for (let i = 0; i < totalParticles; i++) {
    particles.push(new Particle());
  }

  // Generar ráfaga mágica al pasar la página
  function createMagicBurst(direction) {
    const bookRect = book.getBoundingClientRect();
    const spineX = bookRect.left + bookRect.width / 2;
    const startY = bookRect.top + Math.random() * bookRect.height;
    
    // Generar partículas en la línea del lomo
    const burstCount = 18;
    for (let i = 0; i < burstCount; i++) {
      const p = new Particle(
        spineX + (Math.random() * 20 - 10),
        startY + (Math.random() * 120 - 60),
        Math.random() > 0.4 ? 'star' : 'sparkle'
      );
      
      // Velocidades de explosión hacia los lados dependiendo de la dirección
      p.speedX = direction === 'next' ? -(Math.random() * 3 + 1.5) : (Math.random() * 3 + 1.5);
      p.speedY = Math.random() * 3 - 1.5;
      p.life = Math.random() * 40 + 40;
      p.maxLife = p.life;
      p.size = Math.random() * 3.2 + 1.5;
      
      particles.push(p);
    }
  }

  // Bucle de animación de partículas
  function animateParticles() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // Filtrar y actualizar
    particles = particles.filter(p => {
      p.update();
      p.draw();
      
      // Si expira una partícula de burst (vida corta), no la conservamos
      // Pero si es de fondo, la mantenemos reciclándola
      if (p.life <= 0) {
        if (particles.length > totalParticles) {
          return false; // Eliminar ráfaga terminada
        } else {
          // Reciclar partícula de fondo
          p.x = Math.random() * canvas.width;
          p.y = canvas.height + 10;
          p.life = Math.random() * 100 + 100;
          p.maxLife = p.life;
          p.speedX = Math.random() * 0.4 - 0.2;
          p.speedY = -(Math.random() * 0.6 + 0.2);
        }
      }
      return true;
    });

    requestAnimationFrame(animateParticles);
  }

  // --- Inicio de la Aplicación ---
  initBook();
  animateParticles();
});
