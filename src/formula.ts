type ResolvedOptions = Required<Omit<Formula.Options, 'customFields'>> & Pick<Formula.Options, 'customFields'>;

/** An interactive formula editor. */
export class Formula {
    private readonly container: Element;
    private readonly options: ResolvedOptions;
    private readonly input = document.createElement('div');
    private readonly caret = document.createElement('div');

    /**
     * @param parent - The editor wrapper or a selector for it.
     * @param options - Settings for tokenizing input, displaying fields, and handling updates.
     */
    constructor(parent: Element | string, options: Formula.Options = {}) {
        const container = typeof parent === 'string' ? document.querySelector(parent) : parent;
        if (!container) throw new Error('FormulaJS: The editor wrapper was not found.');
        this.container = container;
        this.options = {
            separators: [' ', 'Enter'],
            closers: '+-*/()%^',
            lang: { field: 'Custom Field' },
            onFieldExpand: async () => ({}),
            onUpdate: () => {},
            ...options,
        };
        this.build();
        this.input.addEventListener('click', event => {
            this.input.classList.add('active');
            if (event.target instanceof HTMLSpanElement) {
                event.target.after(this.caret);
            }
        });
        document.addEventListener('click', this.handleClickOutside);
        document.addEventListener('keydown', this.handleKeydown);
    }

    private build(): void {
        this.container.classList.add('formula-js-container');
        this.input.className = 'formula-js-input';
        this.caret.className = 'formula-js-caret';
        this.input.append(this.caret);
        const buttons = document.createElement('div');
        buttons.className = 'formula-js-buttons';
        this.container.textContent = '';
        this.container.append(this.input, buttons);

        if (this.options.customFields) {
            const picker = document.createElement('div');
            picker.className = 'formula-js-fields formula-js-field-children';
            const fieldButton = document.createElement('span');
            fieldButton.className = 'formula-js-tag field-button';
            fieldButton.textContent = this.options.lang.field;
            fieldButton.addEventListener('click', () => {
                const open = fieldButton.classList.toggle('active');
                picker.classList.toggle('formula-js-field-open', open);
                if (!open) {
                    picker.querySelectorAll('.open').forEach(field => field.classList.remove('open'));
                }
            });
            buttons.append(fieldButton);
            this.container.append(picker);
            this.buildFields(picker, this.options.customFields);
        }

        for (const closer of this.options.closers.split('')) {
            const button = document.createElement('span');
            button.className = 'formula-js-tag single';
            button.textContent = closer;
            button.addEventListener('click', () => this.add(closer));
            buttons.append(button);
        }
    }

    private buildFields(wrapper: Element, fields: Formula.Fields, path = '', prefix = ''): void {
        const list = document.createElement('ul');
        wrapper.append(list);
        for (const [key, { name, children, customData }] of Object.entries(fields)) {
            const field = document.createElement('li');
            const fieldPath = path + key;
            const label = prefix ? prefix + ' > ' + name : name;
            field.className = 'formula-js-field';
            field.dataset.field = fieldPath;
            field.dataset.name = label;
            field.innerText = name;
            field.addEventListener('click', () => {
                const tag = document.createElement('span');
                tag.dataset.field = fieldPath;
                tag.innerText = label;
                this.caret.before(tag);
                this.options.onUpdate.call(this, this.get());
            });
            list.append(field);
            if (!children) continue;

            const chevron = document.createElement('span');
            chevron.className = 'children';
            field.append(chevron);
            const childList = document.createElement('li');
            childList.className = 'formula-js-field-children';
            list.append(childList);

            if (children !== true) {
                this.buildFields(childList, children, fieldPath + '.', label);
            }
            chevron.addEventListener('click', event => {
                event.stopPropagation();
                if (!field.classList.toggle('open')) {
                    childList.querySelectorAll('.formula-js-field.open').forEach(child => child.classList.remove('open'));
                }
                if (childList.children.length) return;
                this.options.onFieldExpand.call(this, field, customData)
                    .then(fields => this.buildFields(childList, fields, fieldPath + '.', label))
                    .catch(error => console.log(error));
            });
        }
    }

    private readonly handleClickOutside = (event: MouseEvent): void => {
        const target = event.target instanceof Element ? event.target.closest('.formula-js-input') : null;
        if (target !== this.input) this.input.classList.remove('active');
    };

    private readonly handleKeydown = (event: KeyboardEvent): void => {
        if (!this.input.classList.contains('active')) return;
        if (event.key === 'ArrowLeft' || event.keyCode === 37) {
            this.caret.previousElementSibling?.before(this.caret);
        } else if (event.key === 'ArrowRight' || event.keyCode === 39) {
            this.caret.nextElementSibling?.after(this.caret);
        } else if (this.options.separators.includes(event.key)) {
            event.preventDefault();
            if (this.caret.textContent) this.processInput();
        } else if (event.key.length === 1) {
            if (event.key === 'v' && event.ctrlKey) {
                this.useClipboard();
            } else if (this.options.closers.includes(event.key)) {
                if (this.caret.textContent) this.processInput();
                this.caret.textContent = event.key;
                this.processInput();
            } else {
                this.caret.textContent += event.key;
            }
        } else if (event.key === 'Backspace' || event.keyCode === 8) {
            if (this.caret.textContent) {
                this.caret.textContent = this.caret.textContent.slice(0, -1);
            } else if (this.caret.previousElementSibling) {
                this.caret.previousElementSibling.remove();
                this.options.onUpdate.call(this, this.get());
            }
        }
    };

    private processInput(): void {
        const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
        const separators = this.options.separators.map(separator => separator === 'Enter' ? '\\n' : escape(separator));
        for (const closer of this.options.closers.split('')) {
            const escaped = escape(closer);
            separators.push('(?<=' + escaped + ')', '(?=' + escaped + ')');
        }
        const text = this.caret.textContent ?? '';
        this.caret.textContent = '';
        for (const token of text.split(new RegExp(separators.join('|'), 'u')).filter(Boolean)) {
            const tag = document.createElement('span');
            tag.innerText = token;
            this.caret.before(tag);
        }
        this.options.onUpdate.call(this, this.get());
    }

    private useClipboard(): void {
        navigator.clipboard.readText().then(text => {
            this.caret.textContent += text;
            this.processInput();
        }).catch(error => alert('Error while fetching clipboard: ' + error));
    }

    /** Returns the current formula string using custom field paths for field tags. */
    get(): string {
        return Array.from(this.input.children, tag => tag.getAttribute('data-field') || tag.textContent).join(' ');
    }

    /**
     * Replaces the formula.
     * @param formulaString - The expression to tokenize and insert.
     */
    set(formulaString: string): this {
        return this.clear().add(formulaString);
    }

    /**
     * Adds an expression at the caret.
     * @param formulaString - The expression to tokenize and insert.
     */
    add(formulaString: string): this {
        this.caret.textContent += formulaString;
        this.processInput();
        return this;
    }

    /**
     * Adds a custom field or inserts the path as text if the field is unavailable.
     * @param fieldPath - The custom field key or dotted path.
     */
    addField(fieldPath: string): this {
        const fields = this.container.querySelectorAll<HTMLLIElement>('li.formula-js-field');
        const field = Array.from(fields).find(element => element.dataset.field === fieldPath);
        if (field) {
            field.dispatchEvent(new Event('click'));
        } else {
            console.warn(`FormulaJS: The custom field ${fieldPath} doesn't exist. It has been added in raw form.`);
            this.add(fieldPath);
        }
        return this;
    }

    /** Removes the current formula and caret text. */
    clear(): this {
        this.input.querySelectorAll('span').forEach(tag => tag.remove());
        this.caret.textContent = '';
        return this;
    }

    /** Removes the editor and its event listeners. */
    destroy(): void {
        document.removeEventListener('click', this.handleClickOutside);
        document.removeEventListener('keydown', this.handleKeydown);
        this.container.textContent = '';
        this.container.classList.remove('formula-js-container');
    }

    /**
     * Removes the editor from a wrapper.
     * @param selector - A selector for the editor wrapper.
     */
    static destroy(selector: string): void {
        const container = document.querySelector(selector);
        if (container?.classList.contains('formula-js-container')) {
            container.textContent = '';
            container.classList.remove('formula-js-container');
        }
    }
}

export namespace Formula {
    /** A selectable custom field. */
    export interface Field {
        /** Label displayed in the picker and in inserted tags. */
        name: string;
        /** Child fields, or true to load them through the expansion callback. */
        children?: Fields | boolean;
        /** Data forwarded to the expansion callback. */
        customData?: unknown;
    }

    export type Fields = Record<string, Field>;

    export interface Options {
        /** Keys that turn the input into tags. Defaults to space and Enter. */
        separators?: string[];
        /** Characters that always form separate tags. */
        closers?: string;
        /** Translated labels. The field key labels the custom field button. */
        lang?: Record<string, string>;
        /** Custom fields shown in the picker. */
        customFields?: Fields;
        /** Fetches children for dynamic fields. Receives the field element and its custom data. */
        onFieldExpand?: (this: Formula, field: HTMLLIElement, customData: unknown) => Promise<Fields>;
        /** Receives the formula string whenever the editor updates it. */
        onUpdate?: (this: Formula, value: string) => void;
    }
}
