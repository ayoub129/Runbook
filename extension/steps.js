const database = new Promise((resolve, reject) => {
  const request = indexedDB.open("runbook-pack", 2);
  request.onupgradeneeded = event => {
    const db = request.result;
    const steps = event.oldVersion === 0
      ? db.createObjectStore("steps", { keyPath: "id", autoIncrement: true })
      : request.transaction.objectStore("steps");

    const guides = db.createObjectStore("guides", { keyPath: "id", autoIncrement: true });
    guides.add({ id: 1 });
    steps.createIndex("guideId", "guideId");

    // Keep existing captures and edits together as the first guide.
    const legacy = steps.openCursor();
    legacy.onsuccess = () => {
      const cursor = legacy.result;
      if (!cursor) return;
      cursor.update({ ...cursor.value, guideId: 1 });
      cursor.continue();
    };
  };
  request.onsuccess = () => {
    const db = request.result;
    db.onversionchange = () => db.close();
    resolve(db);
  };
  request.onerror = () => reject(request.error);
});

function position(step) {
  return step.position ?? step.id;
}

function sortSteps(steps) {
  return steps.sort((a, b) => position(a) - position(b));
}

async function write(stores, operation) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(stores, "readwrite");
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error("Guide update failed."));
    operation(transaction);
  });
}

function withCurrentGuide(transaction, callback) {
  const request = transaction.objectStore("guides").openCursor(null, "prev");
  request.onsuccess = () => callback(request.result.value);
}

export function saveStep(step) {
  return write(["guides", "steps"], transaction => {
    withCurrentGuide(transaction, guide => {
      transaction.objectStore("steps").add({ ...step, guideId: guide.id });
    });
  });
}

export function newGuide() {
  return write(["guides", "steps"], transaction => {
    withCurrentGuide(transaction, guide => {
      const count = transaction.objectStore("steps").index("guideId").count(guide.id);
      count.onsuccess = () => {
        if (count.result > 0) transaction.objectStore("guides").add({ createdAt: Date.now() });
      };
    });
  });
}

export async function listGuides() {
  const db = await database;
  return new Promise((resolve, reject) => {
    const request = db.transaction("guides").objectStore("guides").getAll();
    request.onsuccess = () => resolve(request.result.reverse());
    request.onerror = () => reject(request.error);
  });
}

// How many guides have at least one step, and whether the current one does.
export async function guideUsage() {
  const db = await database;
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(["guides", "steps"]);
    transaction.onabort = () => reject(transaction.error ?? new Error("Could not read the guide library."));
    const used = new Set();
    let currentId;
    withCurrentGuide(transaction, guide => {
      currentId = guide.id;
    });
    const cursor = transaction.objectStore("steps").index("guideId").openKeyCursor(null, "nextunique");
    cursor.onsuccess = () => {
      if (!cursor.result) return;
      used.add(cursor.result.key);
      cursor.result.continue();
    };
    transaction.oncomplete = () => resolve({ count: used.size, currentHasSteps: used.has(currentId) });
  });
}

// Delete a guide and its steps. The current guide is only emptied, so there is
// always a guide to record into.
export function deleteGuide(id) {
  return write(["guides", "steps"], transaction => {
    withCurrentGuide(transaction, current => {
      const steps = transaction.objectStore("steps");
      const request = steps.index("guideId").getAllKeys(id);
      request.onsuccess = () => {
        request.result.forEach(key => steps.delete(key));
        if (id !== current.id) transaction.objectStore("guides").delete(id);
      };
    });
  });
}

// Change a guide's own fields, such as its name or introduction.
export function updateGuide(id, fields) {
  return write(["guides"], transaction => {
    const store = transaction.objectStore("guides");
    const request = store.get(id);
    request.onsuccess = () => {
      if (request.result) store.put({ ...request.result, ...fields });
    };
  });
}

// Every guide with its steps in order, read in one transaction for a backup.
export async function readLibrary() {
  const db = await database;
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(["guides", "steps"]);
    transaction.onabort = () => reject(transaction.error ?? new Error("Could not read the guide library."));
    const guides = transaction.objectStore("guides").getAll();
    const steps = transaction.objectStore("steps").getAll();
    transaction.oncomplete = () => resolve(guides.result.map(guide => ({
      ...guide,
      steps: sortSteps(steps.result.filter(step => step.guideId === guide.id))
    })));
  });
}

// Add guides from a backup as new guides next to the existing ones, then open
// a fresh empty guide so new recordings never land inside a restored one.
export function importGuides(guides) {
  return write(["guides", "steps"], transaction => {
    const guideStore = transaction.objectStore("guides");
    const stepStore = transaction.objectStore("steps");
    guides.forEach(({ steps, ...guide }) => {
      const added = guideStore.add({ ...guide, restoredAt: Date.now() });
      added.onsuccess = () => {
        steps.forEach((step, index) => stepStore.add({ ...step, guideId: added.result, position: index + 1 }));
      };
    });
    guideStore.add({ createdAt: Date.now() });
  });
}

export async function listSteps(guideId) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(["guides", "steps"]);
    transaction.onabort = () => reject(transaction.error ?? new Error("Could not load the guide."));
    const load = id => {
      const request = transaction.objectStore("steps").index("guideId").getAll(id);
      request.onsuccess = () => resolve(sortSteps(request.result));
      request.onerror = () => reject(request.error);
    };
    if (guideId === undefined) withCurrentGuide(transaction, guide => load(guide.id));
    else load(guideId);
  });
}

export function updateStep(id, fields, expectedScreenshotRevision) {
  return write(["steps"], transaction => {
    const store = transaction.objectStore("steps");
    const request = store.get(id);
    request.onsuccess = () => {
      const step = request.result;
      if (expectedScreenshotRevision !== undefined &&
          (!step || (step.screenshotRevision ?? 0) !== expectedScreenshotRevision)) {
        transaction.abort();
        return;
      }
      if (step) store.put({ ...step, ...fields });
    };
  });
}

export function deleteStep(id) {
  return write(["steps"], transaction => transaction.objectStore("steps").delete(id));
}

export function moveStep(guideId, id, direction) {
  return write(["steps"], transaction => {
    const store = transaction.objectStore("steps");
    const request = store.index("guideId").getAll(guideId);
    request.onsuccess = () => {
      const steps = sortSteps(request.result);
      const index = steps.findIndex(step => step.id === id);
      const step = steps[index];
      const neighbor = steps[index + direction];
      if (!step || !neighbor) return;
      store.put({ ...step, position: position(neighbor) });
      store.put({ ...neighbor, position: position(step) });
    };
  });
}
