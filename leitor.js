
(() => {
  "use strict";

  const config = window.BOOKVERSE_CONFIG;

  if (!config || !window.supabase) {
    console.error("Configuração do BOOKVERSE não encontrada.");
    return;
  }

  const db = window.supabase.createClient(
    config.SUPABASE_URL,
    config.SUPABASE_ANON_KEY
  );

  const params = new URLSearchParams(window.location.search);
  const bookId = params.get("id");

  const el = {
    title: document.getElementById("readerTitle"),
    author: document.getElementById("readerAuthor"),
    content: document.getElementById("readerContent"),
    status: document.getElementById("readerStatus"),
    scrollMode: document.getElementById("scrollMode"),
    pageMode: document.getElementById("pageMode"),
    navigation: document.getElementById("readerNavigation"),
    previous: document.getElementById("previousPage"),
    next: document.getElementById("nextPage"),
    indicator: document.getElementById("pageIndicator"),
    decrease: document.getElementById("decreaseFont"),
    increase: document.getElementById("increaseFont"),
    theme: document.getElementById("themeToggle"),
    logout: document.getElementById("logoutBtn")
  };

  let user = null;
  let book = null;
  let mode = "scroll";
  let fontSize = 19;
  let pages = [];
  let currentPage = 0;
  let saveTimer = null;
  let restoredPosition = 0;

  function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function showStatus(message) {
    if (el.status) el.status.textContent = message;
  }

  function splitIntoPages(content) {
    const paragraphs = String(content || "")
      .split(/\n\s*\n/)
      .map(text => text.trim())
      .filter(Boolean);

    const result = [];
    let current = [];
    let length = 0;

    paragraphs.forEach(paragraph => {
      if (length + paragraph.length > 2200 && current.length) {
        result.push(current);
        current = [];
        length = 0;
      }

      current.push(paragraph);
      length += paragraph.length;
    });

    if (current.length) result.push(current);

    return result;
  }

  function renderParagraphs(paragraphs) {
    return paragraphs.map(paragraph =>
      `<p>${escapeHTML(paragraph).replace(/\n/g, "<br>")}</p>`
    ).join("");
  }

  function applyFontSize() {
    if (el.content) {
      el.content.style.setProperty("--reader-font-size", `${fontSize}px`);
    }
  }

  function renderScrollMode() {
    mode = "scroll";

    el.scrollMode.classList.add("active");
    el.pageMode.classList.remove("active");
    el.navigation.hidden = true;

    el.content.classList.remove("reader-paged");
    el.content.innerHTML = renderParagraphs(
      pages.flat()
    );

    applyFontSize();

    if (restoredPosition > 0) {
      requestAnimationFrame(() => {
        const max = document.documentElement.scrollHeight -
          window.innerHeight;

        window.scrollTo(0, max * restoredPosition);
      });
    }

    showStatus("Modo de leitura por rolagem.");
  }

  function renderPageMode() {
    mode = "pages";

    el.pageMode.classList.add("active");
    el.scrollMode.classList.remove("active");
    el.navigation.hidden = false;

    el.content.classList.add("reader-paged");

    renderCurrentPage();
    showStatus("Modo de leitura por páginas.");
  }

  function renderCurrentPage() {
    const page = pages[currentPage] || [];

    el.content.innerHTML = renderParagraphs(page);
    el.indicator.textContent =
      `Página ${currentPage + 1} de ${pages.length}`;

    el.previous.disabled = currentPage === 0;
    el.next.disabled = currentPage >= pages.length - 1;

    applyFontSize();

    window.scrollTo({ top: 0, behavior: "smooth" });

    saveProgress();
  }

  function saveProgress() {
    if (!user || !book) return;

    clearTimeout(saveTimer);

    saveTimer = setTimeout(async () => {
      const maxScroll =
        document.documentElement.scrollHeight - window.innerHeight;

      const scrollPosition = maxScroll > 0
        ? Math.min(1, Math.max(0, window.scrollY / maxScroll))
        : 0;

      const { error } = await db
        .from("reading_progress")
        .upsert({
          user_id: user.id,
          book_id: book.id,
          reading_mode: mode,
          current_page: mode === "pages" ? currentPage + 1 : 1,
          scroll_position: mode === "scroll" ? scrollPosition : 0,
          updated_at: new Date().toISOString()
        }, {
          onConflict: "user_id,book_id"
        });

      if (error) {
        console.error("Erro ao salvar progresso:", error);
      }
    }, 1000);
  }

  async function loadProgress() {
    const { data, error } = await db
      .from("reading_progress")
      .select("*")
      .eq("user_id", user.id)
      .eq("book_id", book.id)
      .maybeSingle();

    if (error) {
      console.error("Erro ao carregar progresso:", error);
      return;
    }

    if (!data) return;

    restoredPosition = Number(data.scroll_position) || 0;

    if (data.reading_mode === "pages") {
      currentPage = Math.min(
        Math.max(0, Number(data.current_page || 1) - 1),
        Math.max(0, pages.length - 1)
      );

      renderPageMode();
    } else {
      renderScrollMode();
    }
  }

  async function loadBook() {
    if (!bookId) {
      showStatus("Nenhum livro foi selecionado.");
      el.content.textContent = "Volte para sua biblioteca e escolha um livro.";
      return;
    }

    const { data: sessionData, error: sessionError } =
      await db.auth.getSession();

    if (sessionError || !sessionData.session) {
      showStatus("Você precisa entrar na sua conta para ler.");
      el.content.innerHTML =
        '<p><a href="index.html">Voltar e entrar no BOOKVERSE</a></p>';
      return;
    }

    user = sessionData.session.user;

    const { data, error } = await db
      .from("library_books")
      .select("*")
      .eq("id", bookId)
      .maybeSingle();

    if (error || !data) {
      showStatus("Livro indisponível.");
      el.content.textContent =
        "Este livro não está disponível na sua biblioteca.";
      return;
    }

    book = data;

    el.title.textContent = book.title || "Sem título";
    el.author.textContent = book.author || "Autor desconhecido";

    if (!book.content_text) {
      el.content.innerHTML = `
        <div class="reader-empty">
          <h2>Conteúdo não disponível</h2>
          <p>
            Este livro ainda não possui texto integral cadastrado
            no BOOKVERSE.
          </p>
          <p>Você pode voltar à biblioteca para escolher outro livro.</p>
          <a href="biblioteca.html">Voltar à biblioteca</a>
        </div>
      `;

      showStatus("Texto integral não cadastrado.");
      return;
    }

    pages = splitIntoPages(book.content_text);

    if (!pages.length) {
      showStatus("O conteúdo deste livro está vazio.");
      return;
    }

    await loadProgress();
  }

  el.scrollMode.addEventListener("click", () => {
    renderScrollMode();
    saveProgress();
  });

  el.pageMode.addEventListener("click", () => {
    renderPageMode();
  });

  el.previous.addEventListener("click", () => {
    if (currentPage > 0) {
      currentPage--;
      renderCurrentPage();
    }
  });

  el.next.addEventListener("click", () => {
    if (currentPage < pages.length - 1) {
      currentPage++;
      renderCurrentPage();
    }
  });

  el.increase.addEventListener("click", () => {
    fontSize = Math.min(30, fontSize + 1);
    applyFontSize();
  });

  el.decrease.addEventListener("click", () => {
    fontSize = Math.max(13, fontSize - 1);
    applyFontSize();
  });

  window.addEventListener("scroll", () => {
    if (mode === "scroll") saveProgress();
  });

  if (el.theme) {
    const savedTheme =
      localStorage.getItem("bookverse-theme") || "dark";

    document.documentElement.dataset.theme = savedTheme;

    el.theme.addEventListener("click", () => {
      const next =
        document.documentElement.dataset.theme === "dark"
          ? "light"
          : "dark";

      document.documentElement.dataset.theme = next;
      localStorage.setItem("bookverse-theme", next);
    });
  }

  if (el.logout) {
    el.logout.addEventListener("click", async () => {
      await db.auth.signOut();
      window.location.href = "index.html";
    });
  }

  db.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") {
      window.location.href = "index.html";
    }
  });

  loadBook();
})();
