
(() => {
  "use strict";

  const config = window.BOOKVERSE_CONFIG || {};
  const client = window.supabase?.createClient(
    config.SUPABASE_URL,
    config.SUPABASE_ANON_KEY
  );

  const $ = (id) => document.getElementById(id);

  const titleElement = $("readerTitle");
  const authorElement = $("readerAuthor");
  const contentElement = $("readerContent");
  const statusElement = $("readerStatus");
  const navigation = $("readerNavigation");

  const params = new URLSearchParams(window.location.search);
  const bookId = params.get("id");

  let currentUser = null;
  let currentBook = null;
  let readingMode = "scroll";
  let currentPage = 0;
  let pages = [];
  let saveTimer = null;
  let fontSize = 18;

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  function field(book, names, fallback = "") {
    for (const name of names) {
      if (book?.[name] !== undefined && book[name] !== null) {
        return book[name];
      }
    }
    return fallback;
  }

  function showStatus(message) {
    if (statusElement) statusElement.textContent = message;
  }

  function getBookContent(book) {
    return field(book, [
      "content_text",
      "conteudo",
      "conteúdo",
      "content",
      "texto",
      "texto_completo",
      "full_text",
      "body"
    ], "");
  }

  function splitIntoPages(text) {
    const paragraphs = String(text)
      .split(/\n\s*\n/)
      .map((part) => part.trim())
      .filter(Boolean);

    const result = [];
    let page = [];
    let length = 0;

    paragraphs.forEach((paragraph) => {
      if (length + paragraph.length > 2200 && page.length) {
        result.push(page.join("\n\n"));
        page = [];
        length = 0;
      }

      page.push(paragraph);
      length += paragraph.length;
    });

    if (page.length) result.push(page.join("\n\n"));
    return result.length ? result : ["Este livro ainda não possui conteúdo disponível."];
  }

  function renderScrollContent(text) {
    if (!contentElement) return;

    const paragraphs = String(text)
      .split(/\n\s*\n/)
      .map((part) => part.trim())
      .filter(Boolean);

    contentElement.innerHTML = paragraphs.length
      ? paragraphs.map((paragraph) =>
          `<p>${escapeHTML(paragraph).replace(/\n/g, "<br>")}</p>`
        ).join("")
      : "<p>Este livro ainda não possui conteúdo disponível.</p>";

    contentElement.style.fontSize = `${fontSize}px`;
    if (navigation) navigation.hidden = true;
  }

  function renderPage() {
    if (!contentElement) return;

    const safePage = Math.max(0, Math.min(currentPage, pages.length - 1));
    currentPage = safePage;

    contentElement.innerHTML = pages[safePage]
      .split(/\n\s*\n/)
      .map((paragraph) =>
        `<p>${escapeHTML(paragraph).replace(/\n/g, "<br>")}</p>`
      ).join("");

    contentElement.style.fontSize = `${fontSize}px`;

    if (navigation) navigation.hidden = false;

    const indicator = $("pageIndicator");
    if (indicator) {
      indicator.textContent = `Página ${currentPage + 1} de ${pages.length}`;
    }

    const previous = $("previousPage");
    const next = $("nextPage");

    if (previous) previous.disabled = currentPage <= 0;
    if (next) next.disabled = currentPage >= pages.length - 1;
  }

  function setMode(mode) {
    readingMode = mode === "pages" ? "pages" : "scroll";

    $("scrollMode")?.classList.toggle("active", readingMode === "scroll");
    $("pageMode")?.classList.toggle("active", readingMode === "pages");

    if (readingMode === "pages") {
      renderPage();
    } else {
      renderScrollContent(getBookContent(currentBook));
    }

    saveProgress();
  }

  async function saveProgress() {
    if (!client || !currentUser || !currentBook) return;

    clearTimeout(saveTimer);

    saveTimer = setTimeout(async () => {
      const progress = {
        user_id: currentUser.id,
        book_id: currentBook.id,
        reading_mode: readingMode,
        current_page: readingMode === "pages" ? currentPage + 1 : 0,
        scroll_position: readingMode === "scroll"
          ? Math.round(window.scrollY)
          : 0
      };

      const { error } = await client
        .from("reading_progress")
        .upsert(progress, { onConflict: "user_id,book_id" });

      if (error) {
        console.error("Erro ao salvar progresso:", error);
        showStatus("Não foi possível salvar seu progresso.");
      } else {
        showStatus("Progresso salvo.");
      }
    }, 900);
  }

  async function loadProgress() {
    const { data, error } = await client
      .from("reading_progress")
      .select("reading_mode, current_page, scroll_position")
      .eq("user_id", currentUser.id)
      .eq("book_id", currentBook.id)
      .maybeSingle();

    if (error) {
      console.error("Erro ao carregar progresso:", error);
      return;
    }

    if (!data) return;

    readingMode = data.reading_mode === "pages" ? "pages" : "scroll";
    currentPage = Math.max(0, Number(data.current_page || 1) - 1);

    if (readingMode === "pages") {
      renderPage();
    } else {
      renderScrollContent(getBookContent(currentBook));

      const position = Number(data.scroll_position || 0);
      if (position > 0) {
        setTimeout(() => window.scrollTo(0, position), 250);
      }
    }

    $("scrollMode")?.classList.toggle("active", readingMode === "scroll");
    $("pageMode")?.classList.toggle("active", readingMode === "pages");
  }

  async function loadBook() {
    if (!client) {
      showStatus("A configuração do Supabase não foi carregada.");
      return;
    }

    if (!bookId) {
      showStatus("Nenhum livro foi selecionado.");
      return;
    }

    showStatus("Carregando livro...");

    const { data: sessionData, error: sessionError } =
      await client.auth.getSession();

    if (sessionError) {
      showStatus("Erro ao verificar sua conta.");
      return;
    }

    currentUser = sessionData.session?.user || null;

    if (!currentUser) {
      showStatus("Entre na sua conta para ler seus livros.");
      return;
    }

    const { data: book, error: bookError } = await client
      .from("library_books")
      .select("*")
      .eq("id", bookId)
      .maybeSingle();

    if (bookError) {
      console.error("Erro ao buscar livro:", bookError);
      showStatus("Erro ao carregar livro: " + bookError.message);
      return;
    }

    if (!book) {
      showStatus("Livro não encontrado ou sem acesso à sua biblioteca.");
      return;
    }

    currentBook = book;

    const title = field(book, ["titulo", "title", "nome", "name"], "Livro sem título");
    const author = field(book, ["autor", "author", "autoria"], "Autor não informado");
    const content = getBookContent(book);

    if (titleElement) titleElement.textContent = title;
    if (authorElement) authorElement.textContent = author;

    if (!content) {
      if (contentElement) {
        contentElement.innerHTML =
          "<p>O livro foi encontrado, mas ainda não há texto disponível para leitura.</p>";
      }
      showStatus("Conteúdo do livro não encontrado.");
      return;
    }

    pages = splitIntoPages(content);
    renderScrollContent(content);
    await loadProgress();

    showStatus("Livro carregado.");
  }

  $("scrollMode")?.addEventListener("click", () => setMode("scroll"));
  $("pageMode")?.addEventListener("click", () => setMode("pages"));

  $("previousPage")?.addEventListener("click", () => {
    if (currentPage > 0) {
      currentPage--;
      renderPage();
      saveProgress();
    }
  });

  $("nextPage")?.addEventListener("click", () => {
    if (currentPage < pages.length - 1) {
      currentPage++;
      renderPage();
      saveProgress();
    }
  });

  $("increaseFont")?.addEventListener("click", () => {
    fontSize = Math.min(30, fontSize + 2);
    if (readingMode === "pages") renderPage();
    else renderScrollContent(getBookContent(currentBook));
  });

  $("decreaseFont")?.addEventListener("click", () => {
    fontSize = Math.max(12, fontSize - 2);
    if (readingMode === "pages") renderPage();
    else renderScrollContent(getBookContent(currentBook));
  });

  $("logoutBtn")?.addEventListener("click", async () => {
    await client.auth.signOut();
    window.location.href = "index.html";
  });

  $("themeToggle")?.addEventListener("click", () => {
    document.documentElement.classList.toggle("light-theme");
    document.body.classList.toggle("light-theme");

    const light = document.documentElement.classList.contains("light-theme");
    localStorage.setItem("bookverse-theme", light ? "light" : "dark");
  });

  if (localStorage.getItem("bookverse-theme") === "light") {
    document.documentElement.classList.add("light-theme");
    document.body.classList.add("light-theme");
  }

  window.addEventListener("scroll", () => {
    if (readingMode === "scroll") saveProgress();
  });

  window.addEventListener("beforeunload", () => {
    if (!client || !currentUser || !currentBook) return;

    const progress = {
      user_id: currentUser.id,
      book_id: currentBook.id,
      reading_mode: readingMode,
      current_page: readingMode === "pages" ? currentPage + 1 : 0,
      scroll_position: readingMode === "scroll" ? Math.round(window.scrollY) : 0
    };

    client.from("reading_progress").upsert(progress, {
      onConflict: "user_id,book_id"
    });
  });

  loadBook();
})();
