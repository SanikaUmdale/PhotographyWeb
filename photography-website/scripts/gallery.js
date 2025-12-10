/* gallery.js
   Combined, robust script for:
   - lazy loading
   - filtering (categories)
   - columns control & sorting
   - search + reset
   - lightbox (keyboard nav, prev/next, autoplay, download, share, info)
   - contact modal (open/close/send) WITHOUT redeclaration errors
   - safe when elements are missing
*/

(() => {
  // safe DOM getters
  const $ = id => document.getElementById(id);
  const qsAll = sel => Array.from(document.querySelectorAll(sel));

  // --- Basic references (most pages will have these) ---
  const gallery = $('gallery') || document.querySelector('.gallery');
  const cards = gallery ? Array.from(gallery.querySelectorAll('.card')) : [];
  const chipsContainer = $('chips');
  const searchInput = $('search');
  const resetBtn = $('resetBtn');
  const yearEl = $('year');
  const progEl = $('prog');

  // Lightbox elements (may be absent)
  const lightbox = $('lightbox');
  const lightImg = $('lightImg');
  const meta = $('meta');
  const prevBtn = $('prevBtn');
  const nextBtn = $('nextBtn');
  const closeBtn = $('closeBtn');
  const downloadBtn = $('downloadBtn');
  const shareBtn = $('shareBtn');
  const playPauseBtn = $('playPauseBtn');
  const infoBtn = $('infoBtn');
  const infoPanel = $('infoPanel');
  const exifEl = $('exif');

  // Contact modal (may be absent)
  const contactOpen = $('contactOpen'); // button that opens modal
  const modal = $('modal');
  const modalCancel = $('modalCancel');
  const modalSend = $('modalSend');

  // State
  let visibleList = [...cards];
  let index = 0;
  let autoplay = false;
  let autoplayTimer = null;
  const autoplayInterval = 3500;

  // --- Utility helpers ---
  const safeAddEvent = (el, ev, fn) => { if(el) el.addEventListener(ev, fn); };
  const ensureImageLoads = card => {
    if(!card) return;
    const img = card.querySelector('img');
    if(!img) return;
    if(img.dataset.srcset && !img.getAttribute('srcset')) img.setAttribute('srcset', img.dataset.srcset);
    if(img.dataset.src && (!img.getAttribute('src') || img.getAttribute('src') === '' || img.getAttribute('src').startsWith('data:'))) img.setAttribute('src', img.dataset.src);
    img.onerror = img.onerror || function(){
      this.onerror = null;
      this.src = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="100%" height="100%" fill="#070707"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#9aa" font-family="Arial" font-size="36">Image not found</text></svg>');
      this.style.objectFit = 'contain';
    };
  };

  // --- Year init ---
  if(yearEl) yearEl.textContent = new Date().getFullYear();

  // --- Lazy-load with IntersectionObserver (safe fallback) ---
  if(cards.length) {
    if('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries, obs) => {
        entries.forEach(en => {
          if(en.isIntersecting) {
            ensureImageLoads(en.target);
            obs.unobserve(en.target);
          }
        });
      }, { rootMargin: '300px 0px' });

      cards.forEach(c => io.observe(c));
      // ensure in-viewport ones on load
      cards.forEach(c => { const r = c.getBoundingClientRect(); if(r.top < window.innerHeight + 300) ensureImageLoads(c); });
    } else {
      // no IO -> load all
      cards.forEach(ensureImageLoads);
    }
  }

  // --- Build category chips ---
  if(chipsContainer && cards.length) {
    const categories = new Set();
    cards.forEach(c => (c.dataset.category || '').split(',').map(s => s.trim()).filter(Boolean).forEach(cat => categories.add(cat)));
    const sortedCats = Array.from(categories).sort();

    const allBtn = document.createElement('button');
    allBtn.className = 'chip active';
    allBtn.textContent = 'All';
    allBtn.dataset.cat = 'ALL';
    chipsContainer.appendChild(allBtn);

    sortedCats.forEach(cat => {
      const b = document.createElement('button');
      b.className = 'chip';
      b.textContent = cat;
      b.dataset.cat = cat;
      chipsContainer.appendChild(b);
    });

    // click handler for chips
    safeAddEvent(chipsContainer, 'click', (e) => {
      if(!e.target.matches('.chip')) return;
      [...chipsContainer.querySelectorAll('.chip')].forEach(x => x.classList.remove('active'));
      e.target.classList.add('active');
      const cat = e.target.dataset.cat;
      visibleList = (cat === 'ALL') ? [...cards] : cards.filter(c => (c.dataset.category || '').split(',').map(s => s.trim()).includes(cat));
      applyFilters();
    });
  }

  // --- Columns control ---
  qsAll('[data-cols]').forEach(btn => {
    safeAddEvent(btn, 'click', () => {
      qsAll('[data-cols]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const cols = +btn.dataset.cols || 3;
      if(gallery) gallery.style.gridTemplateColumns = `repeat(${cols},1fr)`;
    });
  });

  // --- Sorting control ---
  qsAll('[data-sort]').forEach(btn => {
    safeAddEvent(btn, 'click', () => {
      qsAll('[data-sort]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      sortCards(btn.dataset.sort);
    });
  });

  function sortCards(mode = 'new') {
    visibleList.sort((a,b) => {
      if(mode === 'title') return (a.dataset.caption||'').localeCompare(b.dataset.caption||'');
      const da = new Date(a.dataset.date || 0).getTime() || 0;
      const db = new Date(b.dataset.date || 0).getTime() || 0;
      return mode === 'new' ? db - da : da - db;
    });
    // re-append in sorted order
    visibleList.forEach(c => gallery && gallery.appendChild(c));
  }

  // --- Search ---
  if(searchInput) {
    safeAddEvent(searchInput, 'input', (e) => {
      const q = e.target.value.trim().toLowerCase();
      applyFilters(); // apply existing filter first
      if(q) {
        cards.forEach(c => {
          const text = ((c.dataset.caption||'') + ' ' + (c.dataset.category||'')).toLowerCase();
          c.style.display = text.includes(q) ? '' : 'none';
        });
      }
    });
  }

  // --- Reset ---
  if(resetBtn) {
    safeAddEvent(resetBtn, 'click', () => {
      if(searchInput) searchInput.value = '';
      qsAll('.chip').forEach(c => c.classList.remove('active'));
      const allChip = qsAll('.chip').find(c => c.dataset.cat === 'ALL');
      if(allChip) allChip.classList.add('active');
      visibleList = [...cards];
      cards.forEach(c => c.style.display = '');
      if(gallery) gallery.style.gridTemplateColumns = 'repeat(3,1fr)';
    });
  }

  function applyFilters() {
    const q = searchInput ? searchInput.value.trim().toLowerCase() : '';
    cards.forEach(c => {
      const hideByFilter = !visibleList.includes(c);
      const text = ((c.dataset.caption||'') + ' ' + (c.dataset.category||'')).toLowerCase();
      const hideBySearch = q && !text.includes(q);
      c.style.display = (hideByFilter || hideBySearch) ? 'none' : '';
    });
  }

  // --- Lightbox core ---
  function getVisibleCards() { return cards.filter(c => c.style.display !== 'none'); }

  function openLightboxAt(pos) {
    const visible = getVisibleCards();
    if(!visible.length) return;
    index = ((pos % visible.length) + visible.length) % visible.length;
    showCardInLightbox(visible[index]);
    if(lightbox) { lightbox.classList.add('open'); lightbox.setAttribute('aria-hidden','false'); document.body.style.overflow = 'hidden'; if(closeBtn) closeBtn.focus(); }
  }

  function showCardInLightbox(card) {
    if(!card) return;
    ensureImageLoads(card);
    const full = card.dataset.full || (card.querySelector('img') && card.querySelector('img').src);
    const caption = card.dataset.caption || (card.querySelector('figcaption') && card.querySelector('figcaption').innerText) || '';
    if(lightImg) { lightImg.src = ''; lightImg.alt = caption; }
    if(meta) meta.textContent = caption;
    // preload
    if(full && lightImg) {
      const im = new Image();
      im.onload = () => lightImg.src = im.src;
      im.src = full;
    }
    // download
    if(downloadBtn) {
      downloadBtn.onclick = () => {
        if(!full) return;
        const a = document.createElement('a'); a.href = full; a.download = full.split('/').pop(); document.body.appendChild(a); a.click(); a.remove();
      };
    }
    // share
    if(shareBtn) {
      shareBtn.onclick = async () => {
        try {
          if(navigator.share) await navigator.share({ title: caption, text: caption, url: window.location.href });
          else { await navigator.clipboard.writeText(window.location.href); alert('Link copied to clipboard'); }
        } catch(e) {}
      };
    }
    // exif panel
    if(exifEl) {
      exifEl.innerHTML = `
        <div><strong>Date:</strong> ${card.dataset.date || '—'}</div>
        <div><strong>Camera:</strong> ${card.dataset.camera || '—'}</div>
        <div><strong>Lens:</strong> ${card.dataset.lens || '—'}</div>
        <div><strong>ISO:</strong> ${card.dataset.iso || '—'}</div>
      `;
    }
    resetProg();
  }

  // prev / next
  if(prevBtn) safeAddEvent(prevBtn, 'click', () => {
    const v = getVisibleCards(); if(!v.length) return;
    index = (index - 1 + v.length) % v.length; showCardInLightbox(v[index]);
  });
  if(nextBtn) safeAddEvent(nextBtn, 'click', () => {
    const v = getVisibleCards(); if(!v.length) return;
    index = (index + 1) % v.length; showCardInLightbox(v[index]);
  });

  // open cards click/keyboard
  cards.forEach(card => {
    safeAddEvent(card, 'click', () => {
      const visible = getVisibleCards();
      const pos = visible.indexOf(card);
      openLightboxAt(pos >= 0 ? pos : 0);
    });
    safeAddEvent(card, 'keydown', e => { if(e.key === 'Enter' || e.key === ' ') { e.preventDefault(); card.click(); } });
  });

  // close handlers
  if(closeBtn) safeAddEvent(closeBtn, 'click', () => closeLightbox());
  if(lightbox) safeAddEvent(lightbox, 'click', e => { if(e.target === lightbox) closeLightbox(); });

  function closeLightbox() { if(lightbox) lightbox.classList.remove('open'); if(lightbox) lightbox.setAttribute('aria-hidden','true'); document.body.style.overflow = ''; stopAutoplay(); }

  // keyboard navigation within lightbox
  safeAddEvent(window, 'keydown', e => {
    if(!lightbox || !lightbox.classList.contains('open')) return;
    if(e.key === 'Escape') closeLightbox();
    if(e.key === 'ArrowRight') if(nextBtn) nextBtn.click();
    if(e.key === 'ArrowLeft') if(prevBtn) prevBtn.click();
    if(e.key === ' ') { e.preventDefault(); toggleAutoplay(); }
  });

  // autoplay
  function startAutoplay(){
    stopAutoplay();
    autoplay = true; if(playPauseBtn) playPauseBtn.textContent = 'Pause';
    let elapsed = 0;
    if(progEl) progEl.style.width = '0%';
    autoplayTimer = setInterval(() => {
      elapsed += 250;
      if(progEl) progEl.style.width = Math.min(100, (elapsed / autoplayInterval) * 100) + '%';
      if(elapsed >= autoplayInterval) {
        if(nextBtn) nextBtn.click();
        elapsed = 0;
        if(progEl) progEl.style.width = '0%';
      }
    }, 250);
  }
  function stopAutoplay(){
    autoplay = false; if(playPauseBtn) playPauseBtn.textContent = 'Play'; clearInterval(autoplayTimer); autoplayTimer = null; if(progEl) progEl.style.width = '0%';
  }
  function toggleAutoplay(){ autoplay ? stopAutoplay() : startAutoplay(); }
  if(playPauseBtn) safeAddEvent(playPauseBtn, 'click', toggleAutoplay);

  // pause autoplay on hover of image
  if(lightImg) {
    safeAddEvent(lightImg, 'mouseenter', () => { if(autoplay) clearInterval(autoplayTimer); });
    safeAddEvent(lightImg, 'mouseleave', () => { if(autoplay) startAutoplay(); });
  }

  // info panel
  if(infoBtn) safeAddEvent(infoBtn, 'click', () => {
    if(!infoPanel) return;
    infoPanel.style.display = infoPanel.style.display === 'block' ? 'none' : 'block';
  });

  function resetProg(){ if(progEl) progEl.style.width = '0%'; }

  // --- contact modal (safe, no redeclare) ---
  // Only attach if the elements exist. Avoid redeclaring variables.
  if(contactOpen && modal) {
    // open
    contactOpen.addEventListener('click', () => {
      modal.classList.add('open');
      modal.style.display = 'flex';
      // focus first input if exists
      const firstInput = modal.querySelector('input, textarea, button');
      if(firstInput) firstInput.focus();
    });
  }
//   if(modalCancel && modal) {
//     modalCancel.addEventListener('click', () => {
//       modal.classList.remove('open');
//       modal.style.display = 'none';
//     });
//   }
  if(modal) {
    modal.addEventListener('click', e => { if(e.target === modal) { modal.classList.remove('open'); modal.style.display = 'none'; }});
  }
  if(modalSend && modal) {
    modalSend.addEventListener('click', () => {
      // find inputs by common IDs (support cfName, cfEmail, cfMessage)
      const nameEl = document.getElementById('cfName');
      const emailEl = document.getElementById('cfEmail');
      const messageEl = document.getElementById('cfMessage');
      const name = nameEl ? nameEl.value.trim() : '';
      const email = emailEl ? emailEl.value.trim() : '';
      const message = messageEl ? messageEl.value.trim() : '';
      if(!name || !email || !message) { alert('Please complete the form.'); return; }
      // default: open mailto (this won't work in background)
      const subject = encodeURIComponent('Contact from portfolio: ' + name);
      const body = encodeURIComponent('Name: ' + name + '\nEmail: ' + email + '\n\n' + message);
      window.location.href = `mailto:sanikaonlystudy@gmail.com?subject=${subject}&body=${body}`;
      modal.classList.remove('open'); modal.style.display = 'none';
    });
  }

  // --- small visual debug (non-blocking) ---
  setTimeout(() => {
    cards.forEach(c => {
      const img = c.querySelector('img');
      if(!img) return;
      if(img.naturalWidth && img.naturalWidth > 0) c.style.outline = '2px solid rgba(0,200,80,0.06)';
      else c.style.outline = '2px dashed rgba(220,80,80,0.06)';
    });
  }, 700);

  // expose debug helper
  window.__gallery = {
    cards,
    openAt: idx => openLightboxAt(idx),
    ensureAll: () => cards.forEach(ensureImageLoads)
  };

})(); // end IIFE
