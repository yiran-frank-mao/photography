import { readPhotoMetadata } from './exif-reader.js';

function reducedMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function initPanels() {
    const triggers = document.querySelectorAll('[data-panel-open]');
    for (const trigger of triggers) {
        const panelId = trigger.dataset.panelOpen;
        const dialog = document.getElementById(panelId);
        if (!(dialog instanceof HTMLDialogElement)) continue;

        for (const closeBtn of dialog.querySelectorAll('[data-panel-close]')) {
            closeBtn.addEventListener('click', () => dialog.close());
        }

        trigger.addEventListener('click', () => {
            if (dialog.open) {
                dialog.close();
                return;
            }
            dialog.showModal();
            trigger.setAttribute('aria-expanded', 'true');
            document.body.classList.add('content-active');
        });

        dialog.addEventListener('close', () => {
            trigger.setAttribute('aria-expanded', 'false');
            document.body.classList.remove('content-active');
        });
    }
}

function onScreen(element) {
    const rect = element.getBoundingClientRect();
    return rect.bottom > 0 && rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth;
}

// Photos fade in over their placeholders once decoded, so none paints
// half-downloaded. Photos that arrive together on screen are staggered.
function initReveal(main) {
    const stagger = 70;
    const maxDelay = 600;
    let revealAt = 0;
    // Photos the CSS fallback already showed, because this script arrived late, stay shown.
    const shown = Array.from(main.querySelectorAll('.thumb'), tile => {
        const img = tile.querySelector('img');
        return Boolean(img) && getComputedStyle(img).opacity !== '0';
    });
    main.classList.add('reveals');

    function reveal(tile) {
        if (tile.classList.contains('revealed')) return;
        let delay = 0;
        if (!reducedMotion() && onScreen(tile)) {
            const now = performance.now();
            revealAt = Math.max(revealAt, now);
            delay = Math.min(revealAt - now, maxDelay);
            revealAt += stagger;
        }
        tile.style.setProperty('--reveal-delay', `${Math.round(delay)}ms`);
        tile.classList.add('revealed');
    }

    for (const [index, tile] of main.querySelectorAll('.thumb').entries()) {
        const img = tile.querySelector('img');
        if (!img || shown[index]) {
            reveal(tile);
            continue;
        }
        // The frame after decoding, so the layout pass queued by the load event runs first.
        const show = () => img.decode().catch(() => {}).then(() => window.requestAnimationFrame(() => reveal(tile)));
        if (img.complete) {
            show();
        } else {
            img.addEventListener('load', show, { once: true });
            img.addEventListener('error', () => reveal(tile), { once: true });
        }
    }
}

// Full photo sizes come from _data/photos.json, so tiles are placed before photos download.
function photoRatio(anchor) {
    const img = anchor?.querySelector('img');
    if (img?.naturalWidth && img.naturalHeight && img.currentSrc === anchor.href) {
        return img.naturalWidth / img.naturalHeight;
    }
    const width = Number(anchor?.dataset.width);
    const height = Number(anchor?.dataset.height);
    return width > 0 && height > 0 ? width / height : 0;
}

function initGalleryLayout(main) {
    const galleryLayout = main.dataset.layout || 'thumbnail';
    if (galleryLayout === 'thumbnail') return;

    const tiles = Array.from(main.querySelectorAll(':scope > .thumb'));
    main.classList.add('gallery-ready');

    if (galleryLayout === 'carousel') {
        initCarousel(main, tiles);
        return;
    }

    let pending = false;
    let previousWidth = 0;

    function scheduleLayout() {
        if (pending) return;
        pending = true;
        window.requestAnimationFrame(() => {
            pending = false;
            const width = main.clientWidth;
            if (!width) return;
            const animate = width === previousWidth && !reducedMotion();
            previousWidth = width;
            layoutTiles(main, tiles, width, galleryLayout, animate);
        });
    }

    for (const tile of tiles) {
        const img = tile.querySelector('img');
        if (!img) continue;
        img.addEventListener('load', scheduleLayout);
        img.addEventListener('error', scheduleLayout);
    }

    const observer = new ResizeObserver(() => {
        if (main.clientWidth !== previousWidth) scheduleLayout();
    });
    observer.observe(main);
    scheduleLayout();
}

const tileBoxes = new WeakMap();

function layoutTiles(main, tileElements, width, galleryLayout, animate = false) {
    const tiles = tileElements.map(element => {
        const img = element.querySelector('img');
        const natural = img?.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 0;
        const ratio = natural || photoRatio(element.querySelector('a.image')) || 1.5;
        return { element, ratio };
    });

    // A photo already on show glides to its new place instead of jumping.
    const place = (tile, left, top, tileWidth, height) => {
        const { element } = tile;
        const before = tileBoxes.get(element);
        tileBoxes.set(element, { left, top, width: tileWidth, height });
        Object.assign(element.style, {
            left: `${left}px`,
            top: `${top}px`,
            width: `${tileWidth}px`,
            height: `${height}px`
        });
        if (!animate || !before || !element.classList.contains('revealed') || !onScreen(element)) return;
        const dx = before.left + before.width / 2 - (left + tileWidth / 2);
        const dy = before.top + before.height / 2 - (top + height / 2);
        const sx = before.width / tileWidth;
        const sy = before.height / height;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sx - 1) < 0.01 && Math.abs(sy - 1) < 0.01) return;
        element.animate(
            [{ transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` }, { transform: 'none' }],
            { duration: 450, easing: 'cubic-bezier(0.2, 0, 0, 1)' }
        );
    };

    if (galleryLayout === 'masonry') {
        const gap = 8;
        const columns = Math.min(4, Math.max(1, Math.floor((width + gap) / (320 + gap))));
        const columnWidth = (width - gap * (columns - 1)) / columns;
        const heights = new Array(columns).fill(0);

        for (const tile of tiles) {
            const shortest = heights.indexOf(Math.min(...heights));
            const height = columnWidth / tile.ratio;
            place(tile, shortest * (columnWidth + gap), heights[shortest], columnWidth, height);
            heights[shortest] += height + gap;
        }

        main.style.height = `${Math.max(0, Math.max(...heights) - gap)}px`;
        return;
    }

    const rowGap = 4;
    const targetHeight = Math.min(Math.max(220, width / 4), width * 0.4);
    let row = [];
    let ratioSum = 0;
    let top = 0;

    const rowHeight = (count, sum) => (width - rowGap * (count - 1)) / sum;

    const finishRow = height => {
        let left = 0;
        for (const tile of row) {
            const tileWidth = tile.ratio * height;
            place(tile, left, top, tileWidth, height);
            left += tileWidth + rowGap;
        }
        top += height + rowGap;
        row = [];
        ratioSum = 0;
    };

    for (const tile of tiles) {
        if (tile.ratio * targetHeight >= width) {
            if (row.length) finishRow(Math.min(targetHeight, rowHeight(row.length, ratioSum)));
            row = [tile];
            finishRow(width / tile.ratio);
            continue;
        }

        const withTile = rowHeight(row.length + 1, ratioSum + tile.ratio);
        if (row.length && withTile < targetHeight) {
            const withoutTile = rowHeight(row.length, ratioSum);
            if (withoutTile - targetHeight <= targetHeight - withTile) {
                finishRow(withoutTile);
            } else {
                row.push(tile);
                finishRow(withTile);
                continue;
            }
        }

        row.push(tile);
        ratioSum += tile.ratio;
    }

    if (row.length) finishRow(Math.min(targetHeight, rowHeight(row.length, ratioSum)));
    main.style.height = `${Math.max(0, top - rowGap)}px`;
}

function initCarousel(main, tiles) {
    const count = tiles.length;
    if (!count) return;

    const viewport = document.createElement('div');
    viewport.className = 'carousel-viewport';
    const track = document.createElement('div');
    track.className = 'carousel-track';
    track.append(...tiles);
    viewport.append(track);
    main.append(viewport);

    main.tabIndex = 0;
    main.setAttribute('role', 'region');
    main.setAttribute('aria-roledescription', 'carousel');
    main.setAttribute('aria-label', 'Photo gallery');

    tiles.forEach((tile, i) => {
        tile.setAttribute('role', 'group');
        tile.setAttribute('aria-roledescription', 'slide');
        tile.setAttribute('aria-label', `${i + 1} / ${count}`);
    });

    let index = 0;
    let previous = null;
    let next = null;
    let counter = null;
    let dots = [];

    function syncUi() {
        tiles.forEach((tile, i) => {
            tile.setAttribute('aria-hidden', i !== index ? 'true' : 'false');
            const anchor = tile.querySelector('a');
            if (anchor) anchor.tabIndex = i === index ? 0 : -1;
        });

        if (!previous || !next || !counter) return;

        const prevDisabled = index === 0;
        const nextDisabled = index === count - 1;
        const active = document.activeElement;

        previous.disabled = prevDisabled;
        next.disabled = nextDisabled;

        if (prevDisabled && active === previous && !nextDisabled) {
            next.focus({ preventScroll: true });
        } else if (nextDisabled && active === next && !prevDisabled) {
            previous.focus({ preventScroll: true });
        }

        counter.textContent = `${index + 1} / ${count}`;
        dots.forEach((dot, i) => {
            if (i === index) dot.setAttribute('aria-current', 'true');
            else dot.removeAttribute('aria-current');
        });
    }

    function goTo(nextIndex, { instant = false } = {}) {
        index = Math.max(0, Math.min(count - 1, nextIndex));
        syncUi();
        const width = track.clientWidth;
        if (width > 0) {
            track.scrollTo({
                left: index * width,
                behavior: instant || reducedMotion() ? 'instant' : 'smooth'
            });
        }
    }

    if (count > 1) {
        previous = document.createElement('button');
        previous.type = 'button';
        previous.className = 'carousel-nav previous';
        previous.setAttribute('aria-label', 'Previous image');
        previous.textContent = '\u276E';

        next = document.createElement('button');
        next.type = 'button';
        next.className = 'carousel-nav next';
        next.setAttribute('aria-label', 'Next image');
        next.textContent = '\u276F';

        counter = document.createElement('div');
        counter.className = 'carousel-counter';
        counter.setAttribute('aria-live', 'polite');
        counter.setAttribute('aria-atomic', 'true');

        previous.addEventListener('click', () => goTo(index - 1));
        next.addEventListener('click', () => goTo(index + 1));
        viewport.append(previous, next, counter);

        if (count <= 12) {
            const indicators = document.createElement('div');
            indicators.className = 'carousel-indicators';
            dots = tiles.map((_, i) => {
                const dot = document.createElement('button');
                dot.type = 'button';
                dot.className = 'carousel-dot';
                dot.setAttribute('aria-label', `Go to image ${i + 1}`);
                dot.addEventListener('click', () => goTo(i));
                indicators.append(dot);
                return dot;
            });
            main.append(indicators);
        }
    }

    const syncFromScroll = () => {
        const width = track.clientWidth;
        if (!width) return;
        const settled = Math.max(0, Math.min(count - 1, Math.round(track.scrollLeft / width)));
        if (settled !== index) {
            index = settled;
            syncUi();
        }
    };

    track.addEventListener('scrollend', syncFromScroll, { passive: true });

    new ResizeObserver(() => {
        const width = track.clientWidth;
        if (width > 0) {
            track.scrollTo({ left: index * width, behavior: 'instant' });
        }
    }).observe(track);

    main.addEventListener('keydown', event => {
        if (document.body.classList.contains('modal-active') || document.body.classList.contains('content-active')) return;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            event.stopPropagation();
            goTo(index + (event.key === 'ArrowLeft' ? -1 : 1));
        }
    });

    goTo(0, { instant: true });
}

function renderExifItems(caption, meta) {
    caption.replaceChildren();
    if (!meta) {
        caption.hidden = true;
        return;
    }

    const fields = [
        meta.model ? { icon: 'icon-camera', text: String(meta.model) } : null,
        meta.aperture !== undefined ? { icon: 'icon-aperture', text: `f/${meta.aperture}` } : null,
        meta.shutterSpeed ? { icon: 'icon-clock', text: String(meta.shutterSpeed) } : null,
        meta.iso !== undefined ? { icon: 'icon-info', text: `ISO ${meta.iso}` } : null
    ].filter(Boolean);

    if (!fields.length) {
        caption.hidden = true;
        return;
    }

    for (const field of fields) {
        const badge = document.createElement('span');
        badge.className = `lightbox-meta-item icon ${field.icon}`;
        badge.textContent = field.text;
        caption.append(badge);
    }
    caption.hidden = false;
}

const LIGHTBOX_NAME = 'lightbox-photo';
const SWIPE_DISTANCE = 50;

function canMorph() {
    return typeof document.startViewTransition === 'function' && !reducedMotion();
}

function wait(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function visible(element) {
    if (!element?.isConnected) return false;
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height || !onScreen(element)) return false;
    return element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
}

let supportsDisplayTransition;
function canTransitionDisplay() {
    if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
    if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete')) return (supportsDisplayTransition = false);
    const probe = document.createElement('div');
    probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
    document.body.append(probe);
    getComputedStyle(probe).display;
    probe.style.display = 'none';
    supportsDisplayTransition = getComputedStyle(probe).display === 'block';
    probe.remove();
    return supportsDisplayTransition;
}

// Firefox and Safari can't keep a closing dialog in the top layer, so it fades out before closing.
async function closeTopLayer(dialog) {
    if (!(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay())) {
        dialog.setAttribute('data-closing', '');
        const animations = dialog.getAnimations({ subtree: true });
        if (animations.length) {
            await Promise.race([Promise.allSettled(animations.map(animation => animation.finished)), wait(500)]);
        }
        if (!dialog.hasAttribute('data-closing')) return;
        dialog.removeAttribute('data-closing');
    }
    dialog.close();
}

function initLightbox(main) {
    const anchors = Array.from(main.querySelectorAll('.thumb > a.image'));
    if (!anchors.length) return;

    const dialog = document.createElement('dialog');
    dialog.id = 'lightbox';
    dialog.className = 'lightbox';
    dialog.tabIndex = -1;
    dialog.setAttribute('closedby', 'any');
    dialog.setAttribute('aria-label', 'Photo viewer');

    const frame = document.createElement('div');
    frame.className = 'lightbox-frame';

    const loader = document.createElement('div');
    loader.className = 'lightbox-loader';
    loader.setAttribute('aria-hidden', 'true');

    const figure = document.createElement('figure');
    figure.className = 'lightbox-figure';

    const image = document.createElement('img');
    image.className = 'lightbox-img';

    const caption = document.createElement('figcaption');
    caption.className = 'lightbox-caption';
    caption.hidden = true;

    const prevButton = document.createElement('button');
    prevButton.type = 'button';
    prevButton.className = 'lightbox-nav previous';
    prevButton.setAttribute('aria-label', 'Previous photo');
    prevButton.hidden = anchors.length <= 1;

    const nextButton = document.createElement('button');
    nextButton.type = 'button';
    nextButton.className = 'lightbox-nav next';
    nextButton.setAttribute('aria-label', 'Next photo');
    nextButton.hidden = anchors.length <= 1;

    const closeButton = document.createElement('button');
    closeButton.type = 'button';
    closeButton.className = 'lightbox-close';
    closeButton.setAttribute('aria-label', 'Close photo viewer');

    figure.append(image, caption);
    frame.append(loader, figure, prevButton, nextButton, closeButton);
    dialog.append(frame);
    document.body.append(dialog);

    // Decoded full photos for the current photo and its neighbours.
    const photos = new Map();
    let currentIndex = 0;
    let loadToken = 0;
    let returnFocus = null;
    let origin = null;
    let originIndex = -1;
    let closing = false;
    let opening = false;
    let stepping = 0;
    let activeTransition = null;
    let motion = Promise.resolve();
    let swipe = null;

    const wrap = index => (index + anchors.length) % anchors.length;

    function photoAt(index) {
        const src = anchors[index].href;
        let photo = photos.get(src);
        if (!photo) {
            const preload = new Image();
            preload.src = src;
            photo = { image: preload, loaded: false };
            photo.ready = preload.decode().then(() => { photo.loaded = true; }, () => {});
            photos.set(src, photo);
        }
        return photo;
    }

    function prefetch() {
        const keep = new Set([-1, 0, 1].map(delta => anchors[wrap(currentIndex + delta)].href));
        for (const src of photos.keys()) {
            if (!keep.has(src)) photos.delete(src);
        }
        for (const delta of [1, -1]) photoAt(wrap(currentIndex + delta));
    }

    function ratioAt(index) {
        const photo = photos.get(anchors[index].href);
        if (photo?.image.naturalWidth) return photo.image.naturalWidth / photo.image.naturalHeight;
        return photoRatio(anchors[index]) || 1.5;
    }

    // Shows the full photo if it is ready, else the gallery's preview of it while it loads.
    function render(index) {
        const anchor = anchors[index];
        const thumb = anchor.querySelector('img');
        const shown = Boolean(thumb?.complete && thumb.naturalWidth);
        const full = photoAt(index).loaded || (shown && thumb.currentSrc === anchor.href);
        const preview = !full && shown ? thumb.currentSrc : '';
        figure.style.setProperty('--ratio', String(ratioAt(index)));
        image.alt = thumb?.alt || 'Photo';
        if (full) image.src = anchor.href;
        else if (preview) image.src = preview;
        image.classList.toggle('is-pending', !full && !preview);
        dialog.classList.toggle('is-loading', !full);
    }

    async function complete(index, token) {
        const photo = photoAt(index);
        await Promise.all([photo.ready, motion]);
        if (token !== loadToken || !dialog.open) return;
        if (photo.image.naturalWidth) figure.style.setProperty('--ratio', String(ratioAt(index)));
        image.src = anchors[index].href;
        image.classList.remove('is-pending');
        dialog.classList.remove('is-loading');
        prefetch();
    }

    function describe(index, token) {
        caption.hidden = true;
        caption.replaceChildren();
        Promise.all([readPhotoMetadata(anchors[index].href), motion]).then(([meta]) => {
            if (token === loadToken) renderExifItems(caption, meta);
        });
    }

    // Morphs `from` into the element returned by `update`.
    function morph(from, update) {
        let to = null;
        from.style.viewTransitionName = LIGHTBOX_NAME;
        const transition = document.startViewTransition(() => {
            from.style.viewTransitionName = '';
            to = update();
            if (to) to.style.viewTransitionName = LIGHTBOX_NAME;
        });
        activeTransition = transition;
        // A newer transition skips this one; leave its names alone.
        const done = () => {
            if (to && activeTransition === transition) to.style.viewTransitionName = '';
        };
        transition.ready.catch(() => {});
        motion = transition.finished.then(done, done);
        return motion;
    }

    function open(index, source) {
        if (dialog.open || closing || opening) return;
        const active = document.activeElement;
        returnFocus = active && active !== document.body ? active : anchors[index];
        currentIndex = wrap(index);
        const token = ++loadToken;
        origin = visible(source) ? source : null;
        originIndex = currentIndex;
        opening = true;
        const show = () => {
            opening = false;
            image.removeAttribute('src');
            render(currentIndex);
            dialog.showModal();
            document.body.classList.add('modal-active');
            return image;
        };
        dialog.classList.toggle('morph', Boolean(origin) && canMorph());
        if (dialog.classList.contains('morph')) {
            morph(origin, show);
        } else {
            motion = Promise.resolve();
            show();
        }
        describe(currentIndex, token);
        complete(currentIndex, token);
    }

    function go(delta) {
        if (!dialog.open || closing || anchors.length <= 1) return;
        currentIndex = wrap(currentIndex + delta);
        const token = ++loadToken;
        if (canMorph()) {
            const root = document.documentElement;
            root.style.setProperty('--lightbox-step', String(delta));
            root.classList.add('lightbox-step');
            stepping++;
            morph(image, () => {
                render(currentIndex);
                return image;
            }).then(() => {
                if (--stepping <= 0) root.classList.remove('lightbox-step');
            });
        } else {
            motion = Promise.resolve();
            render(currentIndex);
            image.animate(
                reducedMotion()
                    ? [{ opacity: 0 }, { opacity: 1 }]
                    : [{ opacity: 0, translate: `${delta * 1.5}rem 0` }, { opacity: 1, translate: '0 0' }],
                { duration: 260, easing: 'cubic-bezier(0.2, 0, 0, 1)' }
            );
        }
        describe(currentIndex, token);
        complete(currentIndex, token);
    }

    // The photo shrinks back into the thumbnail it came from, if that is still on screen.
    function closeTarget() {
        if (originIndex === currentIndex && visible(origin)) return origin;
        const thumb = anchors[currentIndex].querySelector('img');
        return visible(thumb) ? thumb : null;
    }

    function close() {
        if (!dialog.open || closing) return;
        closing = true;
        loadToken++;
        stepping = 0;
        document.documentElement.classList.remove('lightbox-step');
        const target = closeTarget();
        if (target && canMorph() && !image.classList.contains('is-pending')) {
            dialog.classList.add('morph');
            morph(image, () => {
                dialog.close();
                return target;
            });
        } else {
            dialog.classList.remove('morph');
            closeTopLayer(dialog);
        }
    }

    anchors.forEach((anchor, index) => {
        anchor.addEventListener('click', event => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            open(index, anchor.querySelector('img'));
        });
        // Lets the map open a photo so it grows out of the map pin.
        anchor.addEventListener('photo-open', event => {
            event.preventDefault();
            open(index, event.detail?.from);
        });
    });

    prevButton.addEventListener('click', () => go(-1));
    nextButton.addEventListener('click', () => go(1));
    closeButton.addEventListener('click', close);

    document.addEventListener('keydown', event => {
        if (!dialog.open || anchors.length <= 1) return;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            event.stopPropagation();
            go(event.key === 'ArrowLeft' ? -1 : 1);
        }
    });

    // Escape and light dismiss animate too, when the browser lets the close be delayed.
    dialog.addEventListener('cancel', event => {
        if (!event.cancelable) return;
        event.preventDefault();
        close();
    });

    frame.addEventListener('pointerdown', event => {
        swipe = event.pointerType !== 'mouse' && event.isPrimary
            ? { x: event.clientX, y: event.clientY, id: event.pointerId }
            : null;
    });
    frame.addEventListener('pointerup', event => {
        if (!swipe || event.pointerId !== swipe.id) return;
        const dx = event.clientX - swipe.x;
        const dy = event.clientY - swipe.y;
        swipe = null;
        if (Math.abs(dx) > SWIPE_DISTANCE && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
        else if (dy > SWIPE_DISTANCE * 2 && dy > Math.abs(dx) * 1.5) close();
    });
    frame.addEventListener('pointercancel', () => { swipe = null; });

    dialog.addEventListener('close', () => {
        loadToken++;
        closing = false;
        origin = null;
        dialog.removeAttribute('data-closing');
        dialog.classList.remove('is-loading');
        document.body.classList.remove('modal-active');
        photos.clear();
        if (returnFocus?.isConnected) {
            returnFocus.focus({ preventScroll: true });
        }
        returnFocus = null;
    });
}

const main = document.getElementById('main');
initPanels();
if (main) {
    initGalleryLayout(main);
    initReveal(main);
    initLightbox(main);
}
