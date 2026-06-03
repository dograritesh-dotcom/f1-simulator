'use strict';
// ── Garage 3D — RB19 model + fullscreen + driver panel + setup overlay ───────

(function () {

  let _scene, _cam, _ren, _carGrp, _loadedModel;
  let _animId = null, _autoRot = true;
  let _rotY = -0.55, _rotX = 0.15;
  let _mDn = false, _mLast = { x: 0, y: 0 };
  let _curTheme = '';
  let _statusEl = null, _driverEl = null, _setupEl = null;
  let _teamLight = null, _floorSpot = null;
  let _carBaseY = 0;       // rotation pivot's neutral Y
  let _isFullscreen = false;
  let _con = null;

  const COMPOUND_LBL = ['?','C1','C2','C3','SOFT','INT','WET'];
  const COMPOUND_CLR = {1:'#c80000',2:'#ff7700',3:'#ffe000',4:'#f5f5f5',5:'#00cc44',6:'#00aaee'};

  /* ── Scene init ─────────────────────────────────────────────────────── */
  function g3Init() {
    _con = document.getElementById('garage3DContainer');
    if (!_con || typeof THREE === 'undefined') return;
    if (typeof THREE.GLTFLoader === 'undefined') {
      _con.innerHTML = '<div style="color:#f55;padding:40px;font-family:monospace">GLTFLoader not loaded — hard-refresh (Cmd+Shift+R)</div>';
      return;
    }

    const isLight = document.documentElement.dataset.theme === 'light';
    _curTheme = isLight ? 'light' : 'dark';

    if (_animId) { cancelAnimationFrame(_animId); _animId = null; }
    if (_ren)    { _ren.dispose(); }
    _con.innerHTML = '';
    _con.style.position = 'relative';

    const W = _con.clientWidth  || 900;
    const H = _con.clientHeight || 420;

    /* Scene */
    const bgClr = isLight ? 0xe0e2ec : 0x0e0e16;
    _scene = new THREE.Scene();
    _scene.background = new THREE.Color(bgClr);
    _scene.fog = new THREE.Fog(bgClr, 30, isLight ? 70 : 55);

    /* Camera */
    _cam = new THREE.PerspectiveCamera(38, W/H, 0.05, 200);
    _cam.position.set(0, 4.5, 16);
    _cam.lookAt(0, 0, 0);

    /* Renderer */
    _ren = new THREE.WebGLRenderer({ antialias: true });
    _ren.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    _ren.setSize(W, H);
    _ren.shadowMap.enabled = true;
    _ren.shadowMap.type = THREE.PCFSoftShadowMap;
    _ren.toneMapping = THREE.ACESFilmicToneMapping;
    _ren.toneMappingExposure = isLight ? 1.05 : 1.30;
    try { _ren.outputColorSpace = THREE.SRGBColorSpace; } catch(e){}
    _con.appendChild(_ren.domElement);
    _ren.domElement.style.cssText='display:block;cursor:grab;border-radius:10px;width:100%;height:100%';

    /* Lighting */
    if (isLight) {
      _scene.add(new THREE.HemisphereLight(0xffffff, 0xd0d4e8, 2.2));
      const key = new THREE.DirectionalLight(0xfff8f0, 3.5);
      key.position.set(7,16,10); key.castShadow=true;
      key.shadow.mapSize.set(2048,2048);
      Object.assign(key.shadow.camera,{near:.1,far:80,left:-18,right:18,top:16,bottom:-16});
      _scene.add(key);
      const fill = new THREE.DirectionalLight(0xd0e4ff, 1.4);
      fill.position.set(-10,8,-8); _scene.add(fill);
      const bot = new THREE.DirectionalLight(0xffffff, 0.5);
      bot.position.set(0,-8,4); _scene.add(bot);
    } else {
      _scene.add(new THREE.HemisphereLight(0x2c2c54, 0x080810, 2.5));
      const key = new THREE.DirectionalLight(0xfff2d8, 4.0);
      key.position.set(7,16,10); key.castShadow=true;
      key.shadow.mapSize.set(2048,2048);
      Object.assign(key.shadow.camera,{near:.1,far:80,left:-18,right:18,top:16,bottom:-16});
      _scene.add(key);
      const rim = new THREE.DirectionalLight(0x3a66ff, 2.0);
      rim.position.set(-12,5,-9); _scene.add(rim);
      const top = new THREE.DirectionalLight(0x8899cc, 1.0);
      top.position.set(0,14,0); _scene.add(top);
      const fill = new THREE.DirectionalLight(0xffffff, 0.5);
      fill.position.set(3,-5,6); _scene.add(fill);
    }

    /* TEAM-COLOUR side light — recolours per driver */
    _teamLight = new THREE.PointLight(0xffffff, 1.4, 18);
    _teamLight.position.set(4, 3, 5);
    _scene.add(_teamLight);

    /* Floor + grid */
    const floorMat = new THREE.MeshStandardMaterial({
      color: isLight ? 0xc8cad8 : 0x0c0c14,
      metalness: isLight ? 0.05 : 0.85,
      roughness: isLight ? 0.85 : 0.22,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(60,60), floorMat);
    floor.rotation.x = -Math.PI/2;
    floor.position.y = -1.05;
    floor.receiveShadow = true;
    _scene.add(floor);
    const grid = new THREE.GridHelper(40,40,
      isLight ? 0x9090b0 : 0x1a1a30,
      isLight ? 0xb8b8d0 : 0x101020
    );
    grid.position.y = -1.04; _scene.add(grid);

    /* Team-colour floor spotlight (a circle under the car) */
    const spotGeo = new THREE.CircleGeometry(3.5, 48);
    const spotMat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending
    });
    _floorSpot = new THREE.Mesh(spotGeo, spotMat);
    _floorSpot.rotation.x = -Math.PI/2;
    _floorSpot.position.y = -1.043;
    _scene.add(_floorSpot);

    /* Car group (rotation pivot will be the car's geometric centre) */
    _carGrp = new THREE.Group();
    _scene.add(_carGrp);

    /* Loading status */
    _statusEl = document.createElement('div');
    _statusEl.style.cssText = 'position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);font:600 13px "Titillium Web",sans-serif;color:'+(isLight?'#404060':'#a0a0c0')+';letter-spacing:.06em;pointer-events:none;text-align:center';
    _statusEl.textContent = '🏎️  Loading RB19 model…';
    _con.appendChild(_statusEl);

    /* Driver banner (top-left of canvas) */
    _driverEl = document.createElement('div');
    _driverEl.className = 'g3-driver-banner';
    _con.appendChild(_driverEl);

    /* Setup overlay (top-right of canvas) */
    _setupEl = document.createElement('div');
    _setupEl.className = 'g3-setup-panel';
    _con.appendChild(_setupEl);

    /* Maximize button (top-right) */
    const maxBtn = document.createElement('button');
    maxBtn.className = 'g3-maximize-btn';
    maxBtn.title = 'Fullscreen';
    maxBtn.innerHTML = '⛶';
    maxBtn.onclick = window.g3ToggleFullscreen;
    _con.appendChild(maxBtn);
    const closeBtn = document.createElement('button');
    closeBtn.className = 'g3-close-btn';
    closeBtn.title = 'Exit fullscreen';
    closeBtn.innerHTML = '✕';
    closeBtn.onclick = window.g3ToggleFullscreen;
    _con.appendChild(closeBtn);

    /* Hint */
    const hint = document.createElement('div');
    hint.className = 'g3-hint';
    hint.textContent = '↻ drag to rotate freely (360°)';
    _con.appendChild(hint);

    /* ── Load GLB ───────────────────────────────────────────────────────── */
    const loader = new THREE.GLTFLoader();
    loader.load(
      'assets/rb19.glb',
      (gltf) => {
        _loadedModel = gltf.scene;

        // Compute bbox + uniform scale
        const bbox = new THREE.Box3().setFromObject(_loadedModel);
        const size = new THREE.Vector3(); bbox.getSize(size);
        const targetLen = 8.5;
        const longestDim = Math.max(size.x, size.z);
        const scale = targetLen / longestDim;
        _loadedModel.scale.setScalar(scale);

        // Center model inside _carGrp local space → rotation pivots about car centre
        const bb2 = new THREE.Box3().setFromObject(_loadedModel);
        const sz  = new THREE.Vector3(); bb2.getSize(sz);
        const ct  = new THREE.Vector3(); bb2.getCenter(ct);
        _loadedModel.position.x = -ct.x;
        _loadedModel.position.y = -ct.y;
        _loadedModel.position.z = -ct.z;

        // Lift _carGrp so the car visually sits on the floor (y=-1.05)
        const floorY = -1.05;
        _carBaseY    = floorY + sz.y/2;
        _carGrp.position.y = _carBaseY;

        // Camera looks at car centre — fixes "disappears when dragged"
        _cam.lookAt(0, _carBaseY, 0);

        // Shadows + env-map intensity
        _loadedModel.traverse(obj => {
          if (obj.isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
            if (obj.material && obj.material.isMeshStandardMaterial) {
              obj.material.envMapIntensity = isLight ? 0.9 : 0.75;
            }
          }
        });

        _carGrp.add(_loadedModel);
        if (_statusEl) { _statusEl.remove(); _statusEl = null; }

        // Apply current driver / setup state
        updateDriver();
        updateSetup();
      },
      (xhr) => {
        if (_statusEl && xhr.total) {
          const pct = Math.round((xhr.loaded / xhr.total) * 100);
          _statusEl.textContent = `🏎️  Loading RB19… ${pct}%`;
        }
      },
      (err) => {
        console.error('[garage3D] Model load failed:', err);
        if (_statusEl) _statusEl.innerHTML = '⚠️ Could not load car model<br><span style="font-size:11px;opacity:.7">Check console for details</span>';
      }
    );

    /* ── Drag-to-rotate (no clamp → full 360°) ────────────────────────── */
    const cvs = _ren.domElement;
    cvs.addEventListener('mousedown', e => {
      _mDn = true; _mLast = {x:e.clientX, y:e.clientY};
      _autoRot = false; cvs.style.cursor = 'grabbing';
    });
    window.addEventListener('mouseup',   () => { _mDn = false; if (cvs) cvs.style.cursor='grab'; });
    window.addEventListener('mousemove', e => {
      if (!_mDn) return;
      _rotY += (e.clientX - _mLast.x) * 0.008;
      _rotX += (e.clientY - _mLast.y) * 0.006;
      // NO clamp — full 360° rotation in both axes
      _mLast = {x:e.clientX, y:e.clientY};
    });
    cvs.addEventListener('touchstart', e => {
      _mDn = true; _mLast = {x:e.touches[0].clientX, y:e.touches[0].clientY};
      _autoRot = false;
    }, {passive:true});
    cvs.addEventListener('touchend', () => { _mDn = false; });
    cvs.addEventListener('touchmove', e => {
      if (!_mDn) return;
      _rotY += (e.touches[0].clientX - _mLast.x) * 0.008;
      _rotX += (e.touches[0].clientY - _mLast.y) * 0.006;
      _mLast = {x:e.touches[0].clientX, y:e.touches[0].clientY};
    }, {passive:true});

    /* ── Render loop ──────────────────────────────────────────────────── */
    (function tick() {
      _animId = requestAnimationFrame(tick);
      if (_autoRot && _loadedModel) _rotY += 0.0028;
      _carGrp.rotation.y = _rotY;
      _carGrp.rotation.x = _rotX;
      _ren.render(_scene, _cam);
    })();

    /* ── Responsive ───────────────────────────────────────────────────── */
    new ResizeObserver(() => {
      const w = _con.clientWidth, h = _con.clientHeight;
      if (w > 10 && h > 10) {
        _cam.aspect = w/h;
        _cam.updateProjectionMatrix();
        _ren.setSize(w, h);
      }
    }).observe(_con);
  }

  /* ── Update driver (call when DRIVER_GRID idx changes) ───────────────── */
  function updateDriver() {
    const idx    = (typeof selectedDriverIdx !== 'undefined') ? selectedDriverIdx : 0;
    const driver = (typeof DRIVER_GRID !== 'undefined') ? DRIVER_GRID[idx] : null;
    if (!driver) return;
    const tc  = driver.color  || '#cc1100';
    const acc = driver.accent || '#ffffff';

    /* recolour the team-side point light and floor spotlight */
    if (_teamLight)  _teamLight.color.set(tc);
    if (_floorSpot)  _floorSpot.material.color.set(tc);

    /* Driver banner */
    if (_driverEl) {
      _driverEl.innerHTML = `
        <div class="g3-db-num" style="background:${tc};color:${acc}">${driver.num ?? '?'}</div>
        <div class="g3-db-info">
          <div class="g3-db-name">${driver.name || 'YOU'}</div>
          <div class="g3-db-team" style="color:${tc}">${driver.team || 'TEAM'}</div>
        </div>
      `;
    }
  }

  /* ── Update setup (called when wing/ride/tyre changes) ───────────────── */
  function updateSetup() {
    const s = (typeof setup !== 'undefined') ? setup : {};
    const fw = s.frontWingAngle ?? 7;
    const rw = s.rearWingAngle  ?? 8;
    const rh = s.frontRideHeight ?? 35;
    const tc = s.tyreCompound   ?? 3;

    /* Setup info panel */
    if (_setupEl) {
      _setupEl.innerHTML = `
        <div class="g3-sp-title">LIVE SETUP</div>
        <div class="g3-sp-row"><span>FRONT WING</span><b>${fw}°</b></div>
        <div class="g3-sp-row"><span>REAR WING</span><b>${rw}°</b></div>
        <div class="g3-sp-row"><span>RIDE HEIGHT</span><b>${rh}mm</b></div>
        <div class="g3-sp-row"><span>TYRES</span>
          <b style="color:${COMPOUND_CLR[tc]||'#fff'}">${COMPOUND_LBL[tc]||'?'}</b>
        </div>
      `;
    }

    /* Car height changes with ride-height setting */
    if (_carGrp && _carBaseY !== 0) {
      const baseRH = 35;
      const yOffset = ((rh - baseRH) * 0.004);  // mm → world units
      _carGrp.position.y = _carBaseY + yOffset;
    }
  }

  /* ── Fullscreen toggle ───────────────────────────────────────────────── */
  window.g3ToggleFullscreen = function () {
    if (!_con) _con = document.getElementById('garage3DContainer');
    if (!_con) return;
    _isFullscreen = !_isFullscreen;
    _con.classList.toggle('g3-fullscreen', _isFullscreen);
    document.body.classList.toggle('g3-fs-active', _isFullscreen);
    // ResizeObserver handles the actual resize
    setTimeout(() => {
      if (_ren && _cam && _con) {
        const w = _con.clientWidth, h = _con.clientHeight;
        if (w && h) {
          _cam.aspect = w/h;
          _cam.updateProjectionMatrix();
          _ren.setSize(w, h);
        }
      }
    }, 60);
  };

  /* ── ESC to exit fullscreen ──────────────────────────────────────────── */
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && _isFullscreen) window.g3ToggleFullscreen();
  });

  /* ── Public override ─────────────────────────────────────────────────── */
  window.garageDrawCar = function () {
    const isLight = document.documentElement.dataset.theme === 'light';
    const wantTheme = isLight ? 'light' : 'dark';
    if (!_ren || wantTheme !== _curTheme || window._g3ForceReinit) {
      g3Init();
    } else if (_loadedModel) {
      updateDriver();
      updateSetup();
    }
  };

})();
