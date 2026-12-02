(() => {
  'use strict';

  const STORAGE_KEY = 'yt_smart_resume_data';
  let currentSessionVideo = null;
  let promptDismissedInTab = false;
  let lastCheckedUrl = location.href;

  function formatTime(seconds) {
    const totalSeconds = Math.floor(seconds);
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    const paddedMins = hrs > 0 ? String(mins).padStart(2, '0') : String(mins);
    const paddedSecs = String(secs).padStart(2, '0');
    return hrs > 0 ? `${hrs}:${paddedMins}:${paddedSecs}` : `${paddedMins}:${paddedSecs}`;
  }

  function getVideoIdFromUrl(urlString = window.location.href) {
    try {
      const url = new URL(urlString);
      return url.searchParams.get('v');
    } catch {
      return null;
    }
  }

  function isHomePage() {
    return window.location.pathname === '/' && !window.location.search.includes('v=');
  }

  function isYouTubeDarkTheme() {
    if (document.documentElement.hasAttribute('dark') || document.querySelector('ytd-app[dark]')) {
      return true;
    }

    const bgTarget = document.querySelector('ytd-app') || document.body;
    const bgColor = window.getComputedStyle(bgTarget).backgroundColor;
    const rgb = bgColor.match(/\d+/g);

    if (rgb && rgb.length >= 3) {
      const brightness = (parseInt(rgb[0], 10) + parseInt(rgb[1], 10) + parseInt(rgb[2], 10)) / 3;
      return brightness < 128;
    }

    return false;
  }

  function getChannelName() {
    const channelElement = document.querySelector('#upload-info #text a, ytd-channel-name a');
    if (channelElement && channelElement.textContent) {
      const name = channelElement.textContent.trim();
      return name.startsWith('@') ? name : `@${name}`;
    }
    return '@youtube';
  }

  function getVideoTitle() {
    const titleElement = document.querySelector('h1.ytd-watch-metadata yt-formatted-string');
    const title = titleElement ? titleElement.textContent.trim() : document.title.replace(' - YouTube', '');
    return title && title !== 'YouTube' ? title : 'Film YouTube';
  }

  function commitToStorage() {
    if (!currentSessionVideo) return;
    if (currentSessionVideo.time > 3 && (currentSessionVideo.duration - currentSessionVideo.time) > 10) {
      chrome.storage.local.set({
        [STORAGE_KEY]: {
          ...currentSessionVideo,
          timestamp: Date.now()
        }
      });
    }
  }

  function trackVideoProgress() {
    const videoId = getVideoIdFromUrl();
    if (!videoId) return;

    const video = document.querySelector('video.html5-main-video');
    const player = document.querySelector('#movie_player');

    if (!video || !player || player.classList.contains('ad-showing')) return;

    if (video.currentTime > 3 && video.duration) {
      currentSessionVideo = {
        videoId: videoId,
        title: getVideoTitle(),
        channel: getChannelName(),
        time: video.currentTime,
        duration: video.duration
      };

      if ((video.duration - video.currentTime) <= 10) {
        currentSessionVideo = null;
        chrome.storage.local.remove(STORAGE_KEY);
      }
    }
  }

  function removeToast() {
    const existing = document.getElementById('yt-smart-resume-toast');
    if (existing) existing.remove();
  }

  // --- ZARZĄDZANIE WIDOKIEM KOMENTARZY ---
  function setEmptyCommentsState(show) {
    const contentsContainer = document.querySelector('ytd-comments #contents');
    if (!contentsContainer) return;

    let emptyMsg = document.getElementById('yt-native-empty-comments');
    if (show) {
      if (!emptyMsg) {
        emptyMsg = document.createElement('div');
        emptyMsg.id = 'yt-native-empty-comments';
        emptyMsg.className = 'yt-empty-comments-msg';
        emptyMsg.textContent = 'Brak komentarzy';
        contentsContainer.prepend(emptyMsg);
      }
    } else if (emptyMsg) {
      emptyMsg.remove();
    }
  }

  function resetCommentsView() {
    setEmptyCommentsState(false);
    const contentsContainer = document.querySelector('ytd-comments #contents');
    if (contentsContainer) {
      contentsContainer.style.display = '';
      contentsContainer.style.flexDirection = '';
    }
    document.querySelectorAll('ytd-comment-thread-renderer').forEach(thread => {
      thread.style.display = '';
    });
  }

  function createMenuOption(id, labelText, svgIconHtml, onClickHandler) {
    const item = document.createElement('div');
    item.id = id;
    item.className = 'yt-sort-custom-item';
    item.setAttribute('role', 'option');
    item.setAttribute('tabindex', '0');

    item.innerHTML = `${svgIconHtml}<span>${labelText}</span>`;

    item.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onClickHandler(item);
    });

    return item;
  }

  // Wstrzykiwanie opcji sortowania do głównego menu nagłówka komentarzy
  function injectCustomSortOptions() {
    const sortMenu = document.querySelector('ytd-comments-header-renderer tp-yt-paper-listbox#menu');
    if (!sortMenu) return;

    sortMenu.querySelectorAll('a.yt-simple-endpoint, tp-yt-paper-item:not(.yt-sort-custom-item)').forEach(nativeItem => {
      if (!nativeItem.dataset.ytResetBound) {
        nativeItem.dataset.ytResetBound = 'true';
        nativeItem.addEventListener('click', () => {
          sortMenu.querySelectorAll('.yt-sort-custom-item').forEach(el => el.classList.remove('yt-custom-selected'));
          resetCommentsView();
        });
      }
    });

    const handleSelect = (clickedItem, actionFn) => {
      sortMenu.querySelectorAll('.iron-selected').forEach(el => {
        el.classList.remove('iron-selected');
        el.setAttribute('aria-selected', 'false');
      });
      sortMenu.querySelectorAll('.yt-sort-custom-item').forEach(el => {
        el.classList.remove('yt-custom-selected');
      });

      clickedItem.classList.add('yt-custom-selected');
      actionFn(sortMenu);

      const dropdown = sortMenu.closest('tp-yt-iron-dropdown');
      if (dropdown && typeof dropdown.close === 'function') {
        dropdown.close();
      } else if (dropdown) {
        dropdown.style.display = 'none';
      }
    };

    const creatorIcon = `<svg viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z"/></svg>`;
    const oldestIcon = `<svg viewBox="0 0 24 24"><path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z"/></svg>`;

    if (!sortMenu.querySelector('#yt-sort-by-creator')) {
      const creatorOption = createMenuOption('yt-sort-by-creator', 'Od twórcy', creatorIcon, (el) => {
        handleSelect(el, filterCommentsByCreator);
      });
      sortMenu.appendChild(creatorOption);
    }

    if (!sortMenu.querySelector('#yt-sort-oldest')) {
      const oldestOption = createMenuOption('yt-sort-oldest', 'Od najstarszego', oldestIcon, (el) => {
        handleSelect(el, sortCommentsByOldest);
      });
      sortMenu.appendChild(oldestOption);
    }
  }

  // --- OBSŁUGA ZMIANY KOLORU DLA POJEDYNCZYCH KOMENTARZY ---
  function initSingleCommentColorPickers() {
    const commentThreads = document.querySelectorAll('ytd-comment-thread-renderer:not(.ytsr-color-processed)');

    commentThreads.forEach(thread => {
      thread.classList.add('ytsr-color-processed');

      // Unikalny identyfikator komentarza bazujący na linku lub wewnętrznej strukturze
      const authorLink = thread.querySelector('#author-text');
      const commentId = thread.id || (authorLink ? authorLink.getAttribute('href') + thread.innerText.slice(0, 20) : Math.random().toString());

      // Przywrócenie zapisanego koloru z localStorage
      const savedColor = localStorage.getItem(`yt_comment_bg_${commentId}`);
      if (savedColor) {
        applyColorToThread(thread, savedColor);
      }

      // Obserwowanie kliknięcia w menu (trzy kropki) danego komentarza
      const menuButton = thread.querySelector('#menu button, #action-menu-button');
      if (menuButton) {
        menuButton.addEventListener('click', () => {
          setTimeout(() => {
            const popupListbox = document.querySelector('tp-yt-paper-listbox.style-scope.ytd-menu-popup-renderer');
            if (popupListbox && !popupListbox.querySelector('.yt-single-color-picker-item')) {
              
              const colorPickerItem = document.createElement('div');
              colorPickerItem.className = 'yt-sort-custom-item yt-single-color-picker-item';
              colorPickerItem.style.justifyContent = 'space-between';

              const paletteIcon = `<svg viewBox="0 0 24 24"><path d="M12 3c-4.97 0-9 4.03-9 9 0 2.12.74 4.07 1.97 5.61L4.35 19.5c-.39.39-.39 1.02 0 1.41.39.39 1.02.39 1.41 0l1.9-1.9C9.2 19.63 10.55 20 12 20c4.97 0 9-4.03 9-9s-4.03-9-9-9zm0 16c-3.87 0-7-3.13-7-7s3.13-7 7-7 7 3.13 7 7-3.13 7-7 7zm1-11.5v3.5h3.5c.55 0 1 .45 1 1s-.45 1-1 1H13v3.5c0 .55-.45 1-1 1s-1-.45-1-1V13H7.5c-.55 0-1-.45-1-1s.45-1 1-1H11V7.5c0-.55.45-1 1-1s1 .45 1 1z"/></svg>`;
              
              const currentColor = savedColor || '#27272a';

              colorPickerItem.innerHTML = `
                <div style="display: flex; align-items: center;">
                  ${paletteIcon}
                  <span>Zmień kolor tła</span>
                </div>
                <div class="yt-color-input-wrapper">
                  <input type="color" class="yt-single-bg-input" value="${currentColor}">
                </div>
              `;

              popupListbox.appendChild(colorPickerItem);

              const input = colorPickerItem.querySelector('.yt-single-bg-input');
              input.addEventListener('input', (e) => {
                const newColor = e.target.value;
                applyColorToThread(thread, newColor);
                localStorage.setItem(`yt_comment_bg_${commentId}`, newColor);
              });

              colorPickerItem.addEventListener('click', (e) => {
                e.stopPropagation();
              });
            }
          }, 100);
        });
      }
    });
  }

  function applyColorToThread(threadElement, color) {
    threadElement.style.backgroundColor = color;
    threadElement.style.padding = '12px';
    threadElement.style.borderRadius = '12px';
    threadElement.style.transition = 'background-color 0.2s ease';
  }

  // --- FILTROWANIE OD TWÓRCY ---
  function filterCommentsByCreator() {
    resetCommentsView();

    const channelLink = document.querySelector('#upload-info #channel-name a, ytd-video-owner-renderer ytd-channel-name a');
    const channelHandle = channelLink ? channelLink.getAttribute('href') : null;

    const commentThreads = document.querySelectorAll('ytd-comment-thread-renderer');
    let foundCount = 0;

    commentThreads.forEach(thread => {
      const authorLink = thread.querySelector('#author-text');
      const authorHref = authorLink ? authorLink.getAttribute('href') : null;

      const isAuthorBadge = thread.querySelector('ytd-author-comment-badge-renderer, #author-comment-badge');
      const isCreatorHeart = thread.querySelector('#creator-heart, ytd-creator-heart-renderer');
      const isSameChannel = channelHandle && authorHref && authorHref === channelHandle;
      const hasCreatorReply = thread.querySelector('ytd-comment-replies-renderer ytd-author-comment-badge-renderer, ytd-comment-replies-renderer #creator-heart');

      if (isAuthorBadge || isCreatorHeart || isSameChannel || hasCreatorReply) {
        thread.style.display = '';
        foundCount++;
      } else {
        thread.style.display = 'none';
      }
    });

    if (foundCount === 0) {
      setEmptyCommentsState(true);
    }
  }

  // --- SORTOWANIE OD NAJSTARSZEGO ---
  function sortCommentsByOldest(sortMenu) {
    resetCommentsView();

    const nativeOptions = sortMenu.querySelectorAll('a.yt-simple-endpoint, tp-yt-paper-item:not(.yt-sort-custom-item)');
    if (nativeOptions.length >= 2) {
      nativeOptions[1].click();
    }

    setTimeout(() => {
      const contentsContainer = document.querySelector('ytd-comments #contents');
      if (!contentsContainer) return;

      const commentThreads = contentsContainer.querySelectorAll('ytd-comment-thread-renderer');
      if (commentThreads.length === 0) {
        setEmptyCommentsState(true);
        return;
      }

      const continuation = contentsContainer.querySelector('ytd-continuation-item-renderer');
      if (continuation) {
        continuation.style.display = 'none';
      }

      contentsContainer.style.display = 'flex';
      contentsContainer.style.flexDirection = 'column-reverse';
    }, 800);
  }

  // --- OKIENKO WZNAWIANIA ---
  function showResumePrompt(data) {
    if (!isHomePage()) return;
    if (document.getElementById('yt-smart-resume-toast') || promptDismissedInTab) return;

    const gridRenderer = document.querySelector('ytd-rich-grid-renderer');
    if (!gridRenderer) {
      setTimeout(() => showResumePrompt(data), 200);
      return;
    }

    const toast = document.createElement('div');
    toast.id = 'yt-smart-resume-toast';
    if (isYouTubeDarkTheme()) {
      toast.classList.add('ytsr-dark');
    }

    const formattedTime = formatTime(data.time);
    const thumbnailUrl = `https://i.ytimg.com/vi/${data.videoId}/mqdefault.jpg`;

    toast.innerHTML = `
      <div class="ytsr-header">
        <span class="ytsr-badge">Wznów oglądanie</span>
        <button id="ytsr-close" title="Zamknij">&times;</button>
      </div>
      <div class="ytsr-body">
        <div class="ytsr-thumb-wrapper">
          <img src="${thumbnailUrl}" alt="Miniatura" class="ytsr-thumb">
          <span class="ytsr-time-tag">${formattedTime}</span>
        </div>
        <div class="ytsr-info">
          <p class="ytsr-title" title="${data.title}">${data.title}</p>
          <p class="ytsr-subtitle">Zatrzymano na <strong>${formattedTime}</strong></p>
        </div>
      </div>
      <div class="ytsr-actions">
        <button id="ytsr-dismiss" class="ytsr-btn ytsr-btn-secondary">Odrzuć</button>
        <button id="ytsr-resume" class="ytsr-btn ytsr-btn-primary">Kontynuuj film</button>
      </div>
    `;

    document.body.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('ytsr-visible'));

    document.getElementById('ytsr-resume').addEventListener('click', () => {
      const exactSeconds = Math.floor(data.time);
      removeToast();
      chrome.storage.local.remove(STORAGE_KEY, () => {
        window.location.href = `https://www.youtube.com/watch?v=${data.videoId}&t=${exactSeconds}s`;
      });
    });

    const dismissHandler = () => {
      promptDismissedInTab = true;
      removeToast();
      chrome.storage.local.remove(STORAGE_KEY);
    };

    document.getElementById('ytsr-dismiss').addEventListener('click', dismissHandler);
    document.getElementById('ytsr-close').addEventListener('click', dismissHandler);
  }

  function checkAndShowPrompt() {
    if (!isHomePage() || promptDismissedInTab) return;
    chrome.storage.local.get([STORAGE_KEY], (result) => {
      const data = result[STORAGE_KEY];
      if (!data) return;
      if ((Date.now() - data.timestamp) / (1000 * 60 * 60) < 48) {
        showResumePrompt(data);
      } else {
        chrome.storage.local.remove(STORAGE_KEY);
      }
    });
  }

  function init() {
    setInterval(() => {
      if (getVideoIdFromUrl()) {
        trackVideoProgress();
        commitToStorage();
        injectCustomSortOptions();
        initSingleCommentColorPickers();
      }
    }, 1000);

    document.addEventListener('click', (e) => {
      const logoClicked = e.target.closest('ytd-topbar-logo-renderer, a#logo');
      if (logoClicked && currentSessionVideo) {
        commitToStorage();
        promptDismissedInTab = false;
      }
    }, true);

    window.addEventListener('beforeunload', commitToStorage);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') commitToStorage();
    });

    setInterval(() => {
      if (location.href !== lastCheckedUrl) {
        lastCheckedUrl = location.href;
        if (isHomePage()) {
          setTimeout(checkAndShowPrompt, 500);
        } else {
          removeToast();
        }
      }
    }, 500);

    if (isHomePage()) {
      setTimeout(checkAndShowPrompt, 1000);
    }
  }

  init();
})();