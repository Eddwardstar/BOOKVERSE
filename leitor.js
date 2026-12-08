(() => {
  "use strict";

  const config = window.BOOKVERSE_CONFIG || {};
  const $ = id => document.getElementById(id);

  let supabaseClient = null;
  let currentUser = null;
  let currentBook = null;
  let pages = [];
  let currentPage = 0;
  let readerMode = "scroll";
  let scrollSaveTimeout = null;

  function splitIntoPages(text, limit = 1800) {
    const paragraphs = String(text || "")
      .split(/\n\s*\n/)
      .map(p => p.trim())
      .filter(Boolean);

    const result = [];
    let page = "";

    paragraphs.forEach(paragraph => {
      if (page && (page + "\n\n" + paragraph).length > limit) {
        result.push(page);
        page = paragraph;
      } else {
        page += (page ? "\n\n" : "") + paragraph;
      }
    });

    if (page) result.push(page);

    return result.length ? result : [
      "O conteúdo deste livro ainda não está disponível."
    ];
  }

  function showMessage(message) {
    const content = $("readerContent");
    if (content) content.textContent = message;
  }

  async function initializeSupabase() {
    if (
      !config.SUPABASE_URL ||
      !config.SUPABASE_ANON_KEY ||
      !window.supabase
    ) {
      showMessage("Não foi possível conectar ao BOOKVERSE.");
      return false;
    }

    supabaseClient = window.supabase.createClient(
      config.SUPABASE_URL,
      config.SUPABASE_ANON_KEY
    );

    return true;
  }

  async function loadBook() {
    const params = new URLSearchParams(window.location.search);
    const bookId = params.get("id");

    if (!bookId) {
      showMessage("Nenhum livro foi selecionado.");
      return;
    }

    const { data, error } = await supabaseClient
      .from("library_books")
      .select("*")
      .eq("id", bookId)
      .maybeSingle();

    if (error) {
      console.error("Erro ao buscar livro:", error);
      showMessage("Não foi possível abrir este livro.");
      return;
    }

    if (!data) {
      showMessage("Este livro não está disponível na sua biblioteca.");
      return;
    }

    currentBook = data;

    $("readerTitle").textContent = data.title || "Livro sem título";

    if (!data.content_text) {
      showMessage(
        "O texto integral deste livro ainda não está disponível. " +
        "A biblioteca só apresenta conteúdos autorizados para leitura."
      );
      return;
    }

    pages = splitIntoPages(data.content_text);

    await restoreProgress();
    renderReader();
  }

  async function restoreProgress() {
    try {
      const { data, error } = await supabaseClient
        .from("reading_progress")
        .select("reading_mode,current_page,scroll_position")
        .eq("user_id", currentUser.id)
        .eq("book_id", currentBook.id)
        .maybeSingle();

      if (error) throw error;

      if (!data) return;

      readerMode =
        data.reading_mode === "pages" ? "page" : "scroll";

      currentPage = Math.max(
        0,
        Math.min(pages.length - 1, data.current_page || 0)
      );

      if (readerMode === "scroll" && data.scroll_position) {
        requestAnimationFrame(() => {
          $("readerContent").scrollTop = data.scroll_position;
        });
      }
    } catch (error) {
      console.warn("Não foi possível recuperar o progresso:", error);
    }
  }

  async function saveProgress() {
    if (!currentUser || !currentBook) return;

    const content = $("readerContent");

    const progress = {
      user_id: currentUser.id,
      book_id: currentBook.id,
      reading_mode: readerMode === "page" ? "pages" : "scroll",
      current_page: currentPage,
      scroll_position: content?.scrollTop || 0
    };

    try {
      const { error } = await supabaseClient
        .from("reading_progress")
        .upsert(progress, {
          onConflict: "user_id,book_id"
        });

      if (error) throw error;
    } catch (error) {
      console.warn("Não foi possível salvar o progresso:", error);
    }
  }

  function renderReader() {
    const content = $("readerContent");
    const controls = $("pageControls");

    if (!content || !pages.length) return;

    if (readerMode === "page") {
      content.classList.add("page-mode");
      content.textContent = pages[currentPage] || "";
      controls.classList.remove("hidden");

      $("pageCounter").textContent =
        `${currentPage + 1} / ${pages.length}`;

      $("readerModeLabel").textContent = "Leitura por páginas";
    } else {
      content.classList.remove("page-mode");
      content.replaceChildren();

      pages.forEach(text => {
        const paragraph = document.createElement("p");
        paragraph.textContent = text;
        content.appendChild(paragraph);
      });

      controls.classList.add("hidden");
      $("readerModeLabel").textContent = "Rolagem contínua";
    }

    $("prevPage").disabled = currentPage <= 0;
    $("nextPage").disabled = currentPage >= pages.length - 1;

    saveProgress();
  }

  function changeMode(mode) {
    readerMode = mode;
    renderReader();
  }

  function changePage(direction) {
    currentPage = Math.max(
      0,
      Math.min(pages.length - 1, currentPage + direction)
    );

    renderReader();
  }

  function bindEvents() {
    $("scrollMode").addEventListener("click", () => {
      changeMode("scroll");
    });

    $("pageMode").addEventListener("click", () => {
      changeMode("page");
    });

    $("prevPage").addEventListener("click", () => {
      changePage(-1);
    });

    $("nextPage").addEventListener("click", () => {
      changePage(1);
    });

    $("readerContent").addEventListener("scroll", () => {
      if (readerMode !== "scroll") return;

      clearTimeout(scrollSaveTimeout);

      scrollSaveTimeout = setTimeout(() => {
        saveProgress();
      }, 700);
    });
  }

  async function initialize() {
    bindEvents();

    if (!await initializeSupabase()) return;

    const { data, error } = await supabaseClient.auth.getSession();

    if (error || !data.session?.user) {
      const params = new URLSearchParams(window.location.search);
      const id = params.get("id") || "";

      const next = "leitor.html?id=" + encodeURIComponent(id);

      window.location.href =
        "index.html?login=1&next=" + encodeURIComponent(next);

      return;
    }

    currentUser = data.session.user;
    await loadBook();
  }

  document.addEventListener("DOMContentLoaded", initialize);
})();
