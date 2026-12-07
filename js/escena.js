(function () {
  'use strict';

  document.documentElement.classList.add('js-activo');

  /* =========================================================================
     1. INTERACCIÓN ACCESIBLE (MENÚ MÓVIL Y PESTAÑAS DE DEMOSTRACIÓN)
     ========================================================================= */

  function iniciarMenuMovil() {
    var boton = document.getElementById('boton-menu');
    var nav = document.getElementById('navegacion-principal');
    if (!boton || !nav) return;

    function cerrar() {
      nav.classList.remove('abierta');
      boton.setAttribute('aria-expanded', 'false');
    }

    boton.addEventListener('click', function () {
      var abierto = nav.classList.toggle('abierta');
      boton.setAttribute('aria-expanded', abierto ? 'true' : 'false');
    });

    nav.addEventListener('click', function (evento) {
      if (evento.target && evento.target.tagName === 'A') {
        cerrar();
      }
    });

    document.addEventListener('keydown', function (evento) {
      if (evento.key === 'Escape' && nav.classList.contains('abierta')) {
        cerrar();
        boton.focus();
      }
    });
  }

  function iniciarPestanasDemo() {
    var botones = Array.prototype.slice.call(document.querySelectorAll('[data-demo-tab]'));
    if (!botones.length) return;

    function activar(indice, enfocar) {
      for (var i = 0; i < botones.length; i++) {
        var activo = i === indice;
        var btn = botones[i];
        btn.classList.toggle('activo', activo);
        btn.setAttribute('aria-selected', activo ? 'true' : 'false');
        btn.setAttribute('tabindex', activo ? '0' : '-1');
        var idPanel = btn.getAttribute('aria-controls');
        var panel = idPanel ? document.getElementById(idPanel) : null;
        if (panel) {
          panel.classList.toggle('activo', activo);
        }
      }
      if (enfocar) {
        botones[indice].focus();
      }
    }

    for (var i = 0; i < botones.length; i++) {
      (function (idx) {
        botones[idx].addEventListener('click', function () {
          activar(idx, false);
        });
        botones[idx].addEventListener('keydown', function (evento) {
          if (evento.key === 'ArrowRight') {
            evento.preventDefault();
            activar((idx + 1) % botones.length, true);
          } else if (evento.key === 'ArrowLeft') {
            evento.preventDefault();
            activar((idx - 1 + botones.length) % botones.length, true);
          } else if (evento.key === 'Home') {
            evento.preventDefault();
            activar(0, true);
          } else if (evento.key === 'End') {
            evento.preventDefault();
            activar(botones.length - 1, true);
          }
        });
      })(i);
    }

    activar(0, false);
  }

  /* =========================================================================
     2. ESCENA CANVAS LIGADA AL SCROLL + COLIBRÍ ORIGAMI
        - Toda la posición del colibrí y el fondo es función pura del scroll p.
        - Solo el aleteo es continuo en requestAnimationFrame.
        - Se detiene con pestaña oculta y queda fija con prefers-reduced-motion.
     ========================================================================= */

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(edge0, edge1, x) {
    var t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function catmullRom(p0, p1, p2, p3, t) {
    var t2 = t * t;
    var t3 = t2 * t;
    return 0.5 * (
      (2 * p1) +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3
    );
  }

  function iniciarEscena() {
    var canvas = document.getElementById('escena-fondo');
    if (!canvas) return;
    var ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    var puntosGuia = Array.prototype.slice.call(document.querySelectorAll('#guia-vuelo .guia-punto'));
    var heroEscenario = document.querySelector('.hero-escenario');
    var mqReducido = window.matchMedia('(prefers-reduced-motion: reduce)');
    var movimientoReducido = mqReducido.matches;

    var ancho = window.innerWidth;
    var alto = window.innerHeight;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var esMovil = ancho < 960;
    var scrollProgreso = 0;
    var ultimoCapitulo = -1;

    var rafId = 0;
    var tiempoInicio = 0;
    var faseAleteo = 0;

    // Puntos clave de la ruta del colibrí (se recalculan al redimensionar)
    var rutaPuntos = [];
    // Centro inicial del escenario Hero (en fracción de viewport)
    var heroCentroX = 0.76;
    var heroCentroY = 0.44;

    // Datos deterministas preasignados para sobres origami (5 formaciones)
    var NUM_SOBRES = 14;
    var PALETA_SOBRES = [
      { cuerpo: '#5d68f7', solapa: '#7f89ff', borde: '#2c3480', tipo: 'indigo' },
      { cuerpo: '#6aa9ff', solapa: '#96c4ff', borde: '#2f588f', tipo: 'azul' },
      { cuerpo: '#1ad9cb', solapa: '#62f2e7', borde: '#0e6f68', tipo: 'turquesa' },
      { cuerpo: '#1f8a4c', solapa: '#46c178', borde: '#12502c', tipo: 'verde' },
      { cuerpo: '#d65353', solapa: '#f48686', borde: '#6e2424', tipo: 'rojo' }
    ];

    var sobres = [];
    for (var i = 0; i < NUM_SOBRES; i++) {
      var ang = (i / NUM_SOBRES) * Math.PI * 2;
      var radio = 0.14 + (i % 3) * 0.055;
      var carril = i % 3;
      var ordenCarril = Math.floor(i / 3);
      var ladoSync = i % 2 === 0 ? 0 : 1;
      var idxLado = Math.floor(i / 2);
      var angSync = (idxLado / (NUM_SOBRES / 2)) * Math.PI * 2;

      // Red neuronal IA: anillos geométricos simétricos
      var anilloIA = i < 6 ? 0.17 : 0.34;
      var angIA = i < 6
        ? (i / 6) * Math.PI * 2 + 0.3
        : ((i - 6) / (NUM_SOBRES - 6)) * Math.PI * 2 + 0.12;

      // Escudo hexagonal de seguridad / aterrizaje
      var hexLado = i % 6;
      var hexCapa = i < 6 ? 0.22 : (i < 12 ? 0.33 : 0.12);
      var hexAng = (hexLado / 6) * Math.PI * 2 - Math.PI / 2 + (i >= 6 ? 0.25 : 0);

      sobres.push({
        color: PALETA_SOBRES[i % PALETA_SOBRES.length],
        escalaBase: 0.72 + (i % 4) * 0.14,
        // 5 formaciones: [xNorm, yNorm, rotRad, aperturaSolapa]
        f0: [0.74 + Math.cos(ang) * radio * 1.15, 0.44 + Math.sin(ang) * radio * 1.35, ang + 0.6, 0.15],
        f1: [0.14 + ordenCarril * 0.17 + carril * 0.04, 0.20 + carril * 0.28 + (ordenCarril % 2) * 0.05, -0.22 + carril * 0.08, 0.75],
        f2: [
          (ladoSync === 0 ? 0.18 : 0.84) + Math.cos(angSync) * 0.11,
          0.48 + Math.sin(angSync) * 0.27,
          angSync + (ladoSync === 0 ? 0.4 : -0.4),
          0.42
        ],
        f3: [0.50 + Math.cos(angIA) * anilloIA * 1.25, 0.50 + Math.sin(angIA) * anilloIA * 1.15, angIA * 0.5, 0.95],
        f4: [0.50 + Math.cos(hexAng) * hexCapa * 1.32, 0.52 + Math.sin(hexAng) * hexCapa * 1.18, hexAng + Math.PI / 2, 0.25],
        // Coordenadas de trabajo reutilizadas en cada fotograma (cero asignaciones)
        cx: 0,
        cy: 0
      });
    }

    // Partículas geométricas de profundidad (deterministas respecto al scroll)
    var NUM_MOTAS = 34;
    var motas = [];
    for (var m = 0; m < NUM_MOTAS; m++) {
      // Secuencia cuasialeatoria determinista (razón áurea)
      var gx = (m * 0.61803398875) % 1;
      var gy = (m * 0.38196601125 + 0.17) % 1;
      var plano = m % 3; // 0: lejano, 1: medio, 2: cercano
      motas.push({
        x0: gx,
        y0: gy,
        velocidad: 0.45 + plano * 0.55,
        tam: 1.5 + plano * 1.1,
        alfa: 0.14 + plano * 0.11,
        tono: m % 3 === 0 ? '#1ad9cb' : (m % 3 === 1 ? '#6aa9ff' : '#7984ff')
      });
    }

    function calcularRuta() {
      if (heroEscenario && window.scrollY < 40) {
        var rect = heroEscenario.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          heroCentroX = clamp((rect.left + rect.width * 0.52) / ancho, 0.2, 0.85);
          heroCentroY = clamp((rect.top + rect.height * 0.46) / alto, 0.14, 0.65);
        }
      } else {
        heroCentroX = esMovil ? 0.54 : 0.74;
        heroCentroY = esMovil ? 0.22 : 0.45;
      }

      if (esMovil) {
        // Móvil (incluido 360 px): empieza centrado en el escenario abierto superior
        // y desciende por el carril derecho en tamaño compacto sin tapar texto.
        rutaPuntos = [
          { x: heroCentroX, y: heroCentroY, s: 0.56 },
          { x: 0.84, y: 0.22, s: 0.45 },
          { x: 0.87, y: 0.38, s: 0.43 },
          { x: 0.81, y: 0.53, s: 0.44 },
          { x: 0.88, y: 0.67, s: 0.45 },
          { x: 0.82, y: 0.79, s: 0.48 }
        ];
      } else {
        // Escritorio: sobrevuela el cielo abierto del Hero y enlaza los bolsillos
        // abiertos de margen y cabeceras a lo largo de toda la página.
        var margenIzq = ancho >= 1260 ? 0.085 : 0.11;
        var bolsilloDer = ancho >= 1260 ? 0.88 : 0.86;
        rutaPuntos = [
          { x: heroCentroX, y: heroCentroY, s: 1.12 },
          { x: bolsilloDer, y: 0.27, s: 0.96 },
          { x: margenIzq, y: 0.46, s: 0.92 },
          { x: bolsilloDer, y: 0.34, s: 0.98 },
          { x: margenIzq + 0.015, y: 0.54, s: 0.94 },
          { x: bolsilloDer - 0.03, y: 0.38, s: 0.98 },
          { x: 0.80, y: 0.60, s: 1.06 }
        ];
      }
    }

    function evaluarRuta(t) {
      var n = rutaPuntos.length;
      var u = clamp(t, 0, 1) * (n - 1);
      var seg = Math.min(Math.floor(u), n - 2);
      var local = u - seg;

      var p0 = rutaPuntos[Math.max(seg - 1, 0)];
      var p1 = rutaPuntos[seg];
      var p2 = rutaPuntos[seg + 1];
      var p3 = rutaPuntos[Math.min(seg + 2, n - 1)];

      return {
        x: catmullRom(p0.x, p1.x, p2.x, p3.x, local) * ancho,
        y: catmullRom(p0.y, p1.y, p2.y, p3.y, local) * alto,
        s: catmullRom(p0.s, p1.s, p2.s, p3.s, local)
      };
    }

    function actualizarScroll() {
      var maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      scrollProgreso = clamp(window.scrollY / maxScroll, 0, 1);

      var cap = Math.min(5, Math.floor(scrollProgreso * 5.6 + 0.18));
      if (cap !== ultimoCapitulo) {
        ultimoCapitulo = cap;
        for (var i = 0; i < puntosGuia.length; i++) {
          puntosGuia[i].classList.toggle('activo', i === cap);
        }
      }
    }

    function redimensionar() {
      ancho = window.innerWidth;
      alto = window.innerHeight;
      esMovil = ancho < 960;
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.round(ancho * dpr);
      canvas.height = Math.round(alto * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      calcularRuta();
      actualizarScroll();
      dibujarFotograma(movimientoReducido ? 0 : scrollProgreso, movimientoReducido ? 0 : faseAleteo);
    }

    /* -----------------------------------------------------------------------
       CAPA A: ATMÓSFERA Y ANILLOS GEOMÉTRICOS EN PERSPECTIVA (FUNCIÓN PURA p)
       ----------------------------------------------------------------------- */
    function dibujarAtmosferaYHorizonte(p, aveX, aveY) {
      // Fondo base exacto de la app (#14161a)
      var gradBase = ctx.createLinearGradient(0, 0, 0, alto);
      gradBase.addColorStop(0, '#14161a');
      gradBase.addColorStop(0.55, '#11151d');
      gradBase.addColorStop(1, '#0d1118');
      ctx.fillStyle = gradBase;
      ctx.fillRect(0, 0, ancho, alto);

      // Halo principal que acompaña al colibrí y evoluciona del turquesa al azul y verde
      var verdePeso = smoothstep(0.66, 0.90, p) * (1 - smoothstep(0.92, 1.0, p) * 0.35);
      var azulPeso = smoothstep(0.22, 0.65, p) * (1 - verdePeso * 0.5);
      var r1 = Math.round(lerp(26, 31, verdePeso) * (1 - azulPeso * 0.25) + 106 * azulPeso * 0.35);
      var g1 = Math.round(lerp(217, 138, verdePeso) * (1 - azulPeso * 0.22) + 169 * azulPeso * 0.25);
      var b1 = Math.round(lerp(203, 76, verdePeso) * (1 - azulPeso * 0.25) + 255 * azulPeso * 0.35);

      var radioHalo = Math.max(ancho, alto) * (esMovil ? 0.55 : 0.44);
      var halo1 = ctx.createRadialGradient(aveX, aveY, 10, aveX, aveY, radioHalo);
      halo1.addColorStop(0, 'rgba(' + r1 + ',' + g1 + ',' + b1 + ',0.19)');
      halo1.addColorStop(0.45, 'rgba(106,169,255,0.06)');
      halo1.addColorStop(1, 'rgba(20,22,26,0)');
      ctx.fillStyle = halo1;
      ctx.fillRect(0, 0, ancho, alto);

      // Contraluz índigo/azul suave en la diagonal opuesta
      var hx2 = ancho * (0.18 + 0.64 * Math.sin(p * Math.PI * 0.9));
      var hy2 = alto * (0.78 - 0.52 * p);
      var halo2 = ctx.createRadialGradient(hx2, hy2, 10, hx2, hy2, radioHalo * 0.95);
      halo2.addColorStop(0, 'rgba(93,104,247,0.14)');
      halo2.addColorStop(0.5, 'rgba(31,138,76,0.045)');
      halo2.addColorStop(1, 'rgba(20,22,26,0)');
      ctx.fillStyle = halo2;
      ctx.fillRect(0, 0, ancho, alto);

      // Anillos geodésicos en perspectiva que avanzan al bajar y retroceden al subir
      var cx = ancho * (esMovil ? 0.56 : lerp(0.72, 0.50, smoothstep(0, 0.85, p)));
      var cy = alto * lerp(0.42, 0.54, p);
      var baseEscala = Math.min(ancho, alto);
      var totalAnillos = esMovil ? 5 : 7;
      var avanceCiclo = p * 3.0; // 3 ciclos completos de avance al recorrer toda la página

      ctx.save();
      ctx.lineWidth = 1;
      for (var k = 0; k < totalAnillos; k++) {
        var fase = (k / totalAnillos + avanceCiclo) % 1;
        // Curva cúbica para simular profundidad real acercándose a cámara
        var radio = (0.08 + fase * fase * 1.15) * baseEscala;
        var alfa = Math.sin(fase * Math.PI) * (esMovil ? 0.13 : 0.16);
        if (alfa <= 0.005) continue;

        ctx.beginPath();
        ctx.strokeStyle = k % 2 === 0
          ? 'rgba(106,169,255,' + alfa.toFixed(3) + ')'
          : 'rgba(26,217,203,' + (alfa * 0.85).toFixed(3) + ')';

        // Polígono arquitectónico de 12 lados rotando con el scroll
        var lados = 12;
        var rotAnillo = p * Math.PI * 1.1 + k * 0.24;
        for (var v = 0; v <= lados; v++) {
          var a = rotAnillo + (v / lados) * Math.PI * 2;
          var px = cx + Math.cos(a) * radio * 1.18;
          var py = cy + Math.sin(a) * radio * 0.82;
          if (v === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }

      // Meridianos sutiles que giran en función pura de p
      var numRayos = esMovil ? 6 : 10;
      ctx.strokeStyle = 'rgba(138,164,206,0.065)';
      for (var r = 0; r < numRayos; r++) {
        var angR = (r / numRayos) * Math.PI * 2 + p * 0.9;
        var rIn = baseEscala * 0.10;
        var rOut = baseEscala * 1.15;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(angR) * rIn * 1.18, cy + Math.sin(angR) * rIn * 0.82);
        ctx.lineTo(cx + Math.cos(angR) * rOut * 1.18, cy + Math.sin(angR) * rOut * 0.82);
        ctx.stroke();
      }
      ctx.restore();
    }

    /* -----------------------------------------------------------------------
       CAPA B: MOTAS GEOMÉTRICAS CON PARALAJE PURO DEL SCROLL
       ----------------------------------------------------------------------- */
    function dibujarMotas(p) {
      var limite = esMovil ? 18 : NUM_MOTAS;
      ctx.save();
      for (var i = 0; i < limite; i++) {
        var m = motas[i];
        var yNorm = (m.y0 - p * m.velocidad) % 1;
        if (yNorm < 0) yNorm += 1;
        var xNorm = (m.x0 + Math.sin(p * Math.PI * 2 + i) * 0.025 + 1) % 1;

        var x = xNorm * ancho;
        var y = yNorm * alto;
        var s = m.tam;

        ctx.globalAlpha = m.alfa;
        ctx.fillStyle = m.tono;
        ctx.beginPath();
        ctx.moveTo(x, y - s);
        ctx.lineTo(x + s * 0.85, y);
        ctx.lineTo(x, y + s);
        ctx.lineTo(x - s * 0.85, y);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    /* -----------------------------------------------------------------------
       CAPA C: SOBRES ORIGAMI COREOGRAFIADOS EN 5 CAPÍTULOS (FUNCIÓN PURA p)
       ----------------------------------------------------------------------- */
    function interpolarFormacion(sobre, p) {
      // Tramos: 0->0.24 (f0->f1), 0.24->0.48 (f1->f2), 0.48->0.72 (f2->f3), 0.72->0.94 (f3->f4)
      var a, b, t;
      if (p < 0.24) {
        a = sobre.f0; b = sobre.f1; t = smoothstep(0.0, 0.24, p);
      } else if (p < 0.48) {
        a = sobre.f1; b = sobre.f2; t = smoothstep(0.24, 0.48, p);
      } else if (p < 0.72) {
        a = sobre.f2; b = sobre.f3; t = smoothstep(0.48, 0.72, p);
      } else {
        a = sobre.f3; b = sobre.f4; t = smoothstep(0.72, 0.94, p);
      }
      var x0 = a[0];
      var y0 = a[1];
      if (esMovil && p < 0.24) {
        x0 = heroCentroX + (a[0] - 0.74) * 0.9;
        y0 = heroCentroY + (a[1] - 0.44) * 0.65;
      }
      return {
        x: lerp(x0, b[0], t) * ancho,
        y: lerp(y0, b[1], t) * alto,
        rot: lerp(a[2], b[2], t) + p * 0.35,
        apertura: lerp(a[3], b[3], t)
      };
    }

    function dibujarSobresOrigami(p) {
      var limite = esMovil ? 9 : NUM_SOBRES;
      var escalaDisp = esMovil ? 0.68 : 1.0;

      // Pesos visuales por capítulo (conexiones IA y escudo de seguridad)
      var pesoIA = smoothstep(0.54, 0.70, p) * (1 - smoothstep(0.78, 0.90, p));
      var pesoEscudo = smoothstep(0.76, 0.92, p);

      // Evaluar y guardar posiciones para poder trazar aristas entre sobres
      var estados = [];
      for (var i = 0; i < limite; i++) {
        var est = interpolarFormacion(sobres[i], p);
        sobres[i].cx = est.x;
        sobres[i].cy = est.y;
        estados.push(est);
      }

      // Red de conexiones en el capítulo de IA
      if (pesoIA > 0.01) {
        ctx.save();
        ctx.lineWidth = 1.1;
        for (var a = 0; a < limite; a++) {
          for (var b = a + 1; b < limite; b++) {
            var dx = sobres[a].cx - sobres[b].cx;
            var dy = sobres[a].cy - sobres[b].cy;
            var dist = Math.sqrt(dx * dx + dy * dy);
            var maxDist = esMovil ? 150 : 280;
            if (dist < maxDist) {
              var alfaLinea = (1 - dist / maxDist) * 0.28 * pesoIA;
              ctx.strokeStyle = (a + b) % 2 === 0
                ? 'rgba(106,169,255,' + alfaLinea.toFixed(3) + ')'
                : 'rgba(26,217,203,' + alfaLinea.toFixed(3) + ')';
              ctx.beginPath();
              ctx.moveTo(sobres[a].cx, sobres[a].cy);
              ctx.lineTo(sobres[b].cx, sobres[b].cy);
              ctx.stroke();
            }
          }
        }
        ctx.restore();
      }

      // Polígono protector en el capítulo de Seguridad y Descargas
      if (pesoEscudo > 0.01) {
        var scx = ancho * 0.5;
        var scy = alto * 0.52;
        var sRad = Math.min(ancho, alto) * (esMovil ? 0.34 : 0.36);
        ctx.save();
        ctx.strokeStyle = 'rgba(31,138,76,' + (0.28 * pesoEscudo).toFixed(3) + ')';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (var h = 0; h <= 6; h++) {
          var ha = (h / 6) * Math.PI * 2 - Math.PI / 2 + (1 - pesoEscudo) * 0.5;
          var hx = scx + Math.cos(ha) * sRad * 1.25;
          var hy = scy + Math.sin(ha) * sRad * 1.05;
          if (h === 0) ctx.moveTo(hx, hy);
          else ctx.lineTo(hx, hy);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Dibujar cada sobre origami plegado
      for (var j = 0; j < limite; j++) {
        var sObj = sobres[j];
        var e = estados[j];
        var w = 22 * sObj.escalaBase * escalaDisp;
        var h2 = 14 * sObj.escalaBase * escalaDisp;

        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.rotate(e.rot);
        ctx.globalAlpha = esMovil ? 0.34 : 0.44;

        // Cuerpo principal del sobre
        ctx.fillStyle = sObj.color.cuerpo;
        ctx.strokeStyle = sObj.color.borde;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-w * 0.5, -h2 * 0.5);
        ctx.lineTo(w * 0.5, -h2 * 0.5);
        ctx.lineTo(w * 0.5, h2 * 0.5);
        ctx.lineTo(-w * 0.5, h2 * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Pliegue inferior diagonal (estilo papiroflexia)
        ctx.fillStyle = sObj.color.borde;
        ctx.globalAlpha = esMovil ? 0.22 : 0.3;
        ctx.beginPath();
        ctx.moveTo(-w * 0.5, h2 * 0.5);
        ctx.lineTo(0, -h2 * 0.05);
        ctx.lineTo(w * 0.5, h2 * 0.5);
        ctx.closePath();
        ctx.fill();

        // Solapa superior articulada según el capítulo (se abre/cierra con el scroll)
        ctx.globalAlpha = esMovil ? 0.46 : 0.62;
        ctx.fillStyle = sObj.color.solapa;
        var puntaY = lerp(h2 * 0.16, -h2 * 0.92, e.apertura);
        ctx.beginPath();
        ctx.moveTo(-w * 0.5, -h2 * 0.5);
        ctx.lineTo(w * 0.5, -h2 * 0.5);
        ctx.lineTo(0, puntaY);
        ctx.closePath();
        ctx.fill();

        ctx.restore();
      }
    }

    /* -----------------------------------------------------------------------
       CAPA D: ESTELA LUMINOSA DESPLEGADA DE 0 A p (AVANZA Y RETROCEDE)
       ----------------------------------------------------------------------- */
    function dibujarEstelaVuelo(p) {
      if (p <= 0.002) return;
      var pasos = esMovil ? 44 : 76;
      var muestras = [];
      for (var i = 0; i <= pasos; i++) {
        var t = (i / pasos) * p;
        muestras.push(evaluarRuta(t));
      }

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Halo exterior difuso
      for (var k = 1; k < muestras.length; k++) {
        var frac = k / muestras.length;
        var a1 = muestras[k - 1];
        var a2 = muestras[k];
        var alfa = frac * frac * (esMovil ? 0.24 : 0.34);

        ctx.strokeStyle = 'rgba(26,217,203,' + alfa.toFixed(3) + ')';
        ctx.lineWidth = (esMovil ? 4 : 8) * frac;
        ctx.beginPath();
        ctx.moveTo(a1.x, a1.y);
        ctx.lineTo(a2.x, a2.y);
        ctx.stroke();

        // Filamento central nítido azul-turquesa
        ctx.strokeStyle = frac > 0.55
          ? 'rgba(130,245,235,' + (alfa * 1.9).toFixed(3) + ')'
          : 'rgba(106,169,255,' + (alfa * 1.7).toFixed(3) + ')';
        ctx.lineWidth = (esMovil ? 1.2 : 1.9) * (0.4 + 0.6 * frac);
        ctx.beginPath();
        ctx.moveTo(a1.x, a1.y);
        ctx.lineTo(a2.x, a2.y);
        ctx.stroke();
      }

      // Hitos origami fijos a lo largo del recorrido ya volado
      var pasoHito = 0.075;
      for (var th = pasoHito; th < p - 0.015; th += pasoHito) {
        var pt = evaluarRuta(th);
        var frescura = clamp(1 - (p - th) * 1.6, 0.2, 1);
        var r = (esMovil ? 2.4 : 3.4) * frescura;
        ctx.fillStyle = 'rgba(26,217,203,' + (0.55 * frescura).toFixed(3) + ')';
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y - r);
        ctx.lineTo(pt.x + r, pt.y);
        ctx.lineTo(pt.x, pt.y + r);
        ctx.lineTo(pt.x - r, pt.y);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();
    }

    /* -----------------------------------------------------------------------
       CAPA E: COLIBRÍ ORIGAMI ARTICULADO (FIEL AL LOGO DE COLIBRÍMAIL)
       ----------------------------------------------------------------------- */
    function trazarPoligono(puntos, relleno, trazo, grosor) {
      ctx.beginPath();
      ctx.moveTo(puntos[0][0], puntos[0][1]);
      for (var i = 1; i < puntos.length; i++) {
        ctx.lineTo(puntos[i][0], puntos[i][1]);
      }
      ctx.closePath();
      if (relleno) {
        ctx.fillStyle = relleno;
        ctx.fill();
      }
      if (trazo) {
        ctx.strokeStyle = trazo;
        ctx.lineWidth = grosor || 1.6;
        ctx.lineJoin = 'round';
        ctx.stroke();
      }
    }

    function dibujarColibri(p, faseAla) {
      var pos = evaluarRuta(p);
      // Tangente pura del scroll para inclinar y orientar el vuelo de forma natural
      var delta = 0.008;
      var pPrev = evaluarRuta(Math.max(0, p - delta));
      var pNext = evaluarRuta(Math.min(1, p + delta));
      var vx = pNext.x - pPrev.x;
      var vy = pNext.y - pPrev.y;

      // Orientación horizontal natural con envergadura completa durante los tramos
      // y giro suave en perspectiva al cambiar de dirección.
      var mirarIzquierda = 1;
      if (!esMovil) {
        var giroSuave = Math.tanh(-vx / 4.2);
        var anclaInicioFin = clamp((1 - smoothstep(0.02, 0.10, p)) + smoothstep(0.88, 0.97, p), 0, 1);
        mirarIzquierda = lerp(giroSuave, 1, anclaInicioFin);
        if (Math.abs(mirarIzquierda) < 0.16) {
          mirarIzquierda = mirarIzquierda >= 0 ? 0.16 : -0.16;
        }
      }

      // Inclinación aerodinámica ligada al scroll
      var inclinacion = clamp((vy / 95) * (mirarIzquierda >= 0 ? -0.26 : 0.26), -0.34, 0.34);
      var escala = pos.s * (esMovil ? 1.0 : Math.min(1.18, ancho / 1240));

      // Curva de aleteo rápido y orgánico de colibrí (fija si movimientoReducido)
      var batida = movimientoReducido ? 0.18 : (Math.sin(faseAla) + 0.24 * Math.sin(faseAla * 2));
      var batidaTrasera = movimientoReducido ? -0.1 : (Math.sin(faseAla + 0.55) + 0.2 * Math.sin((faseAla + 0.55) * 2));
      // Micro-sustentación sutil ligada al aleteo (0 si movimiento reducido)
      var sustentoY = movimientoReducido ? 0 : Math.sin(faseAla * 0.5) * 2.2;

      ctx.save();
      ctx.translate(pos.x, pos.y + sustentoY);

      // Resplandor suave detrás del colibrí
      var aura = ctx.createRadialGradient(0, 0, 6, 0, 0, 86 * escala);
      aura.addColorStop(0, 'rgba(26,217,203,0.24)');
      aura.addColorStop(0.5, 'rgba(93,104,247,0.11)');
      aura.addColorStop(1, 'rgba(20,22,26,0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, 86 * escala, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(inclinacion);
      ctx.scale(mirarIzquierda * escala, escala);

      var pliegue = '#0d1424';

      // --- 1. ALA TRASERA TURQUESA (aleteo continuo) ---
      ctx.save();
      ctx.translate(2, -10);
      ctx.rotate(-0.18 + batidaTrasera * 0.42);
      ctx.scale(1, 0.84 + batidaTrasera * 0.22);

      // Eco translúcido de velocidad al aletear
      if (!movimientoReducido) {
        trazarPoligono(
          [[0, 0], [42, -52], [32, -8]],
          'rgba(26,217,203,0.18)',
          null
        );
      }
      trazarPoligono([[0, 0], [44, -46], [30, -14]], '#1ad9cb', pliegue, 1.8);
      trazarPoligono([[0, 0], [30, -14], [14, 2]], '#12a99d', pliegue, 1.6);
      ctx.restore();

      // --- 2. COLA ORIGAMI BIFURCADA (turquesa + índigo) ---
      ctx.save();
      ctx.rotate(clamp(vy / 240, -0.14, 0.14));
      trazarPoligono([[12, 22], [32, 26], [42, 48], [22, 34]], '#1ad9cb', pliegue, 1.8);
      trazarPoligono([[22, 34], [42, 48], [32, 56], [18, 39]], '#5d68f7', pliegue, 1.8);
      trazarPoligono([[12, 22], [22, 34], [14, 30]], '#129f94', pliegue, 1.4);
      ctx.restore();

      // --- 3. CUERPO Y PECHO ORIGAMI ---
      trazarPoligono([[-24, -14], [-10, -24], [-4, 12], [-18, 22]], '#26e8d9', pliegue, 1.9);
      trazarPoligono([[-10, -24], [8, -8], [16, 23], [-4, 12]], '#15bdb0', pliegue, 1.9);
      trazarPoligono([[-18, 22], [-4, 12], [16, 23], [2, 26]], '#0e8f86', pliegue, 1.7);

      // --- 4. CABEZA, PICO AFILADO Y OJO DIAMANTE ---
      trazarPoligono([[-30, -24], [-18, -32], [-7, -26], [-12, -16], [-24, -14]], '#21dfd0', pliegue, 1.8);
      trazarPoligono([[-18, -32], [-7, -26], [-2, -12], [-12, -16]], '#13aba0', pliegue, 1.6);

      // Pico dividido en cara superior luminosa e inferior sombreada
      trazarPoligono([[-29, -23], [-64, -22], [-28, -19.5]], '#4cf7ea', pliegue, 1.3);
      trazarPoligono([[-28, -19.5], [-64, -22], [-26, -16.5]], '#11968b', pliegue, 1.3);

      // Ojo geométrico con destello
      trazarPoligono([[-24, -23.5], [-18, -25.2], [-16, -21.2], [-21.5, -20]], '#0b101e', null);
      ctx.fillStyle = '#c8fffb';
      ctx.beginPath();
      ctx.arc(-20.2, -23.2, 1.15, 0, Math.PI * 2);
      ctx.fill();

      // --- 5. ALA FRONTAL EN FORMA DE SOBRE PLEGADO (firma de icon.png) ---
      ctx.save();
      ctx.translate(3, -8);
      ctx.rotate(-0.08 + batida * 0.34);
      ctx.scale(1, 0.88 + batida * 0.18);

      // Halo sutil de batida en la punta del ala
      if (!movimientoReducido) {
        trazarPoligono(
          [[2, -4], [60, -26], [68, 12], [10, 28]],
          'rgba(106,169,255,0.14)',
          null
        );
      }

      // Base del sobre en índigo (facetas plegadas)
      trazarPoligono([[0, 0], [56, -24], [66, 10], [10, 30]], '#5d68f7', pliegue, 2.2);
      // Cara sombreada inferior derecha del sobre
      trazarPoligono([[10, 30], [34, 8], [66, 10]], '#4852d8', pliegue, 1.9);
      // Cara lateral luminosa derecha
      trazarPoligono([[56, -24], [66, 10], [34, 8]], '#6e79ff', pliegue, 1.9);
      // Solapa triangular turquesa plegada sobre el sobre (idéntica al icono)
      trazarPoligono([[0, 0], [56, -24], [32, 12]], '#22e4d5', pliegue, 2.2);
      // Pliegue interior brillante en la solapa
      trazarPoligono([[0, 0], [56, -24], [36, -6]], '#38f0e2', null);

      ctx.restore();
      ctx.restore();
    }

    function dibujarFotograma(p, faseAla) {
      var posAve = evaluarRuta(p);
      dibujarAtmosferaYHorizonte(p, posAve.x, posAve.y);
      dibujarMotas(p);
      dibujarSobresOrigami(p);
      dibujarEstelaVuelo(p);
      dibujarColibri(p, faseAla);
    }

    function bucleAnimacion(ahora) {
      if (document.hidden || movimientoReducido) {
        rafId = 0;
        return;
      }
      if (!tiempoInicio) tiempoInicio = ahora;
      // Velocidad de aleteo continua (~9.2 Hz en radianes: sensación viva de colibrí)
      faseAleteo = ((ahora - tiempoInicio) * 0.001) * 26.0;
      dibujarFotograma(scrollProgreso, faseAleteo);
      rafId = window.requestAnimationFrame(bucleAnimacion);
    }

    function arrancarSiProcede() {
      if (movimientoReducido || document.hidden) {
        detener();
        dibujarFotograma(scrollProgreso, 0);
        return;
      }
      if (!rafId) {
        tiempoInicio = 0;
        rafId = window.requestAnimationFrame(bucleAnimacion);
      }
    }

    function detener() {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    // Listener de scroll estrictamente passive
    window.addEventListener('scroll', function () {
      actualizarScroll();
      if (movimientoReducido) {
        // En movimiento reducido la escena permanece fija (no se anima con el scroll)
        return;
      }
      if (!rafId && !document.hidden) {
        dibujarFotograma(scrollProgreso, faseAleteo);
      }
    }, { passive: true });

    window.addEventListener('resize', redimensionar, { passive: true });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        detener();
      } else {
        arrancarSiProcede();
      }
    });

    if (typeof mqReducido.addEventListener === 'function') {
      mqReducido.addEventListener('change', function (evento) {
        movimientoReducido = evento.matches;
        if (movimientoReducido) {
          detener();
          dibujarFotograma(0, 0);
        } else {
          actualizarScroll();
          arrancarSiProcede();
        }
      });
    }

    redimensionar();
    if (movimientoReducido) {
      dibujarFotograma(0, 0);
    } else {
      arrancarSiProcede();
    }
  }

  iniciarMenuMovil();
  iniciarPestanasDemo();
  iniciarEscena();
})();
