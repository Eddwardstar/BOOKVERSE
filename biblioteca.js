
(() => {
  "use strict";

  const config = window.BOOKVERSE_CONFIG || {};
  const client = window.supabase?.createClient(
    config.SUPABASE_URL,
    config.SUPABASE_ANON_KEY
  );

  const $ = (id) => document.getElementById(id);

  const grid = $("libraryGrid");
  const empty = $("libraryEmpty");
  const count = $("libraryCount");
  const userLabel = $("userLabel");
  const toast = $("toast");

  let allBooks = [];
  let progressByBook = {};
  let activeFilter = "all";

  function notify(message) {
    if (toast) {
      toast.textContent = message;
      toast.classList.add("show");
      clearTimeout(notify.timer);
      notify.timer = setTimeout(() => toast.classList.remove("show"), 3500);
    } else {
      console.error(message);
    }
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  function get(book, names, fallback = "") {
    for (const name of names) {
      if (book?.[name] !== undefined && book[name] !== null) {
        return book[name];
      }
    }
    return fallback;
  }

  function titleOf(book) {
    return get(book, ["titulo", "title", "nome", "name"], "Livro sem título");
  }

  function authorOf(book) {
    return get(book, ["autor", "author"], "Autor não informado");
  }

  function coverOf(book) {
    return get(book, [
      "cover_url", "capa_url", "cover", "thumbnail", "image_url"
    ]);
  }

  function genreOf(book) {
    return get(book, [
      "genre", "genrer", "genero", "gênero", "categoria", "category"
    ], "Outros");
  }

  function progressOf(book) {
    return progressByBook[String(book.id)];
  }

  function matchesFilter(book) {
    if (activeFilter === "all") return true;

    const progress = progressOf(book);

    if (activeFilter === "reading") {
      return !!progress && (
        Number(progress.current_page || 0) > 0 ||
        Number(progress.scroll_position || 0) > 0
      );
    }

    if (activeFilter === "finished") {
      return !!progress && progress.status === "finished";
    }

    if (activeFilter === "favorites") {
      return !!book.is_favorite;
    }

    return String(genreOf(book)).toLowerCase() === activeFilter.toLowerCase();
  }

  function renderBooks() {
    if (!grid) return;

    const visibleBooks = allBooks.filter(matchesFilter);

    if (count) {
      count.textContent =
        `${visibleBooks.length} ${visibleBooks.length === 1 ? "livro" : "livros"}`;
    }

    if (!visibleBooks.length) {
      grid.innerHTML = "";
      if (empty) {
        empty.hidden = false;
        empty.textContent = allBooks.length
          ? "Nenhum livro corresponde a este filtro."
          : "Ainda não existem livros cadastrados no catálogo.";
      }
      return;
    }

    if (empty) empty.hidden = true;

    grid.innerHTML = visibleBooks.map((book) => {
      const id = book.id;
      const title = titleOf(book);
      const author = authorOf(book);
      const cover = coverOf(book);
      const progress = progressOf(book);

      const coverHTML = cover
        ? `<img src="${escapeHTML(cover)}" alt="Capa de ${escapeHTML(title)}" loading="lazy" onerror="this.style.display='none';this.parentElement.querySelector('.library-cover-placeholder').hidden=false">`
        : "";

      const placeholder = `
        <div class="library-cover-placeholder" ${cover ? "hidden" : ""}>
          ${escapeHTML(title)}
        </div>
      `;

      const readingText = progress
        ? Number(progress.current_page || 0) > 0
          ? `Página ${Number(progress.current_page)}`
          : "Leitura iniciada"
        : escapeHTML(genreOf(book));

      return `
        <article class="book-card library-book-card">
          <a class="book-cover" href="leitor.html?id=${encodeURIComponent(id)}" aria-label="Abrir ${escapeHTML(title)}">
            ${coverHTML}
            ${placeholder}
          </a>
          <div class="book-info">
            <h3>${escapeHTML(title)}</h3>
            <p>${escapeHTML(author)}</p>
            <p class="library-progress">${escapeHTML(readingText)}</p>
            <a class="button button-primary" href="leitor.html?id=${encodeURIComponent(id)}">
              ${progress ? "Continuar lendo" : "Abrir livro"}
            </a>
          </div>
        </article>
      `;
    }).join("");
  }

  async function loadBooks() {
    if (!client) {
      notify("Supabase não foi configurado. Confira o config.js.");
      return;
    }

    if (grid) {
      grid.innerHTML = "<p>Preparando sua biblioteca...</p>";
    }

    // Busca o catálogo inteiro diretamente na tabela books.
    const { data, error } = await client
      .from("books")
      .select("*");

    if (error) {
      console.error("Erro ao carregar books:", error);
      if (grid) grid.innerHTML = "";
      if (empty) {
        empty.hidden = false;
        empty.textContent =
          "Não foi possível carregar o catálogo: " + error.message;
      }
      notify("Erro ao buscar os livros. Verifique as permissões da tabela books.");
      return;
    }

    allBooks = (data || []).sort((a, b) =>
      titleOf(a).localeCompare(titleOf(b), "pt-BR")
    );

    const { data: sessionData } = await client.auth.getSession();
    const user = sessionData?.session?.user;

    if (user) {
      if (userLabel) {
        userLabel.textContent =
          user.user_metadata?.display_name || user.email || "Minha conta";
      }

      const { data: progress, error: progressError } = await client
        .from("reading_progress")
        .select("book_id, reading_mode, current_page, scroll_position, status")
        .eq("user_id", user.id);

      if (progressError) {
        console.warn("Não foi possível carregar o progresso:", progressError);
      } else {
        progressByBook = {};
        (progress || []).forEach((item) => {
          progressByBook[String(item.book_id)] = item;
        });
      }
    } else if (userLabel) {
      userLabel.textContent = "Visitante";
    }

    renderBooks();
  }

  document.querySelectorAll("[data-library-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      activeFilter = button.dataset.libraryFilter || "all";

      document.querySelectorAll("[data-library-filter]").forEach((item) => {
        item.classList.toggle("active", item === button);
      });

      renderBooks();
    });
  });

  $("logoutBtn")?.addEventListener("click", async () => {
    const { error } = await client.auth.signOut();
    if (error) return notify(error.message);
    window.location.href = "index.html";
  });

  $("loginOpen")?.addEventListener("click", () => {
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

  loadBooks();
})();
