import { installFakeDocument, uninstallFakeDocument } from "fake-dom/FakeDocument.js";
import { KeyboardEvent } from "fake-dom/FakeKeyboardEvent.js";
import { FakeMouseEvent } from "fake-dom/FakeMouseEvent.js";
import { assertEquals, assertExists, assertInstanceOf, assertStrictEquals, assertThrows } from "std/testing/asserts.ts";
import { Popover } from "../../../../../../studio/src/ui/popoverMenus/Popover.js";
import { PopoverManager } from "../../../../../../studio/src/ui/popoverMenus/PopoverManager.js";
import { waitForMicrotasks } from "../../../../../../src/util/waitForMicroTasks.js";
import { assertIsType, testTypes } from "../../../../shared/typeAssertions.js";

function basicManager() {
	installFakeDocument();
	const manager = new PopoverManager();
	return {
		manager,
		uninstall() {
			uninstallFakeDocument();
		},
	};
}

Deno.test({
	name: "popover creation",
	async fn() {
		const { manager, uninstall } = basicManager();
		try {
			assertEquals(manager.curtainEl.parentElement, null);

			const popover = manager.addPopover();
			assertExists(manager.curtainEl.parentElement);
			assertStrictEquals(manager.getLastPopover(), popover);

			// The event listener is added in the next event loop, so we need to wait for this.
			await waitForMicrotasks();

			// Clicking the popover should not close it
			const mouseEvent1 = new FakeMouseEvent("click");
			popover.el.dispatchEvent(mouseEvent1);
			assertExists(manager.curtainEl.parentElement);
			assertStrictEquals(manager.getLastPopover(), popover);

			// But clicking any other element should
			const mouseEvent2 = new FakeMouseEvent("click");
			document.body.dispatchEvent(mouseEvent2);
			assertEquals(manager.curtainEl.parentElement, null);

			const popover2 = manager.addPopover();
			assertEquals(manager.removePopover(popover2), true);
			assertEquals(manager.removePopover(popover2), false);

			popover2.close();
			assertThrows(() => {
				manager.getLastPopover();
			});

			// Creating popover with custom class
			class ExtendedPopOver extends Popover {
				/**
				 * @param {PopoverManager} manager
				 * @param {number} arg1
				 * @param {string} arg2
				 */
				constructor(manager, arg1, arg2) {
					super(manager);
					this.arg1 = arg1;
					this.arg2 = arg2;
				}
			}
			const popover3 = manager.addPopover(ExtendedPopOver, 123, "foo");
			assertInstanceOf(popover3, ExtendedPopOver);
			assertEquals(popover3.arg1, 123);
			assertEquals(popover3.arg2, "foo");

			// Wait for click event listener to get removed
			await waitForMicrotasks();
		} finally {
			uninstall();
		}
	},
});

testTypes({
	name: "addPopover has the correct return type and parameter types",
	fn() {
		const { manager } = basicManager();

		const result1 = manager.addPopover();

		// Verify that the type is a Popover and nothing else
		const popoverInstance = new Popover(manager);
		assertIsType(popoverInstance, result1);
		// @ts-expect-error Verify that the type isn't 'any'
		assertIsType(true, result1);

		class FooPopOver extends Popover {}
		const result2 = manager.addPopover(FooPopOver);
		// Verify that the type is a Popover and nothing else
		const fooInstance = new FooPopOver(manager);
		assertIsType(fooInstance, result2);
		// @ts-expect-error Verify that the type isn't 'any'
		assertIsType(true, result2);

		class ArgumentsPopover extends Popover {
			/**
			 * @param {PopoverManager} manager
			 * @param {number} arg1
			 * @param {string} arg2
			 */
			constructor(manager, arg1, arg2) {
				super(manager);
			}
		}
		manager.addPopover(ArgumentsPopover, 1, "str");
		// @ts-expect-error Verify that the right amount of arguments are required
		manager.addPopover(ArgumentsPopover);
		// @ts-expect-error Verify that the right amount of arguments are required
		manager.addPopover(ArgumentsPopover, 1, "str", "extra arg");
		// @ts-expect-error Verify that the right type of arguments are checked
		manager.addPopover(ArgumentsPopover, "str", 1);
	},
});

Deno.test({
	name: "context menu creation",
	async fn() {
		const { manager, uninstall } = basicManager();
		try {
			assertEquals(manager.curtainEl.parentElement, null);

			const contextMenu = manager.createContextMenu();
			assertExists(manager.curtainEl.parentElement);
			assertStrictEquals(manager.getLastPopover(), contextMenu);

			const contextMenu2 = manager.createContextMenu();
			assertExists(manager.curtainEl.parentElement);

			assertStrictEquals(manager.removePopover(contextMenu2), true);
			assertStrictEquals(manager.removePopover(contextMenu2), false);

			assertEquals(manager.removePopover(contextMenu), true);
			assertEquals(manager.removePopover(contextMenu), false);

			// Some extra code is run in the next event loop when creating a popover.
			// We need to wait for this code to run, otherwise the test sanitizer will complain.
			await waitForMicrotasks();
		} finally {
			uninstall();
		}
	},
});

Deno.test({
	name: "Only the studio and project selector behind the curtain become inert",
	async fn() {
		const { manager, uninstall } = basicManager();
		try {
			const root = document.createElement("div");
			root.classList.add("studio-window-root");
			const selector = document.createElement("div");
			selector.classList.add("project-selector-window");
			document.body.append(root, selector);

			const first = manager.addPopover();
			const second = manager.addPopover();
			await waitForMicrotasks();
			assertEquals(root.inert, true);
			assertEquals(selector.inert, true);
			assertEquals(!!first.el.inert, false);
			assertEquals(!!second.el.inert, false);
			assertEquals(!!manager.curtainEl.inert, false);

			first.close();
			assertEquals(root.inert, true);
			second.setNeedsCurtain(false);
			assertEquals(root.inert, false);
			assertEquals(selector.inert, false);

			second.setNeedsCurtain(true);
			assertEquals(root.inert, true);
			second.close();
			assertEquals(root.inert, false);
		} finally {
			uninstall();
		}
	},
});

Deno.test({
	name: "Escape dismisses one popover at a time and preserves existing inert state",
	async fn() {
		const { manager, uninstall } = basicManager();
		try {
			const root = document.createElement("div");
			root.classList.add("studio-window-root");
			root.inert = true;
			document.body.appendChild(root);
			const first = manager.addPopover();
			const second = manager.createContextMenu();
			await waitForMicrotasks();

			const consumed = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
			consumed.preventDefault();
			document.body.dispatchEvent(consumed);
			assertEquals(second.destructed, false);

			document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
			assertEquals(second.destructed, true);
			assertEquals(first.destructed, false);
			document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
			assertEquals(first.destructed, true);
			assertEquals(root.inert, true);
		} finally {
			uninstall();
		}
	},
});

Deno.test({
	name: "Clicking outside closes all popovers and restores the background",
	async fn() {
		const { manager, uninstall } = basicManager();
		try {
			const root = document.createElement("div");
			root.classList.add("studio-window-root");
			document.body.appendChild(root);
			const first = manager.addPopover();
			const second = manager.addPopover();
			await waitForMicrotasks();

			document.body.dispatchEvent(new FakeMouseEvent("click"));
			assertEquals(first.destructed, true);
			assertEquals(second.destructed, true);
			assertEquals(root.inert, false);
		} finally {
			uninstall();
		}
	},
});

Deno.test({
	name: "popover without a curtain",
	async fn() {
		const { manager, uninstall } = basicManager();
		try {
			const popover = manager.addPopover();
			popover.setNeedsCurtain(false);

			assertEquals(manager.curtainEl.parentElement, null);

			// The event listener is added in the next event loop, so we need to wait for this.
			await waitForMicrotasks();

			// Clicking the popover should not close it
			const mouseEvent1 = new FakeMouseEvent("click");
			popover.el.dispatchEvent(mouseEvent1);
			assertEquals(manager.curtainEl.parentElement, null);
			assertStrictEquals(manager.getLastPopover(), popover);

			// But clicking any other element should
			const mouseEvent2 = new FakeMouseEvent("click");

			document.body.dispatchEvent(mouseEvent2);

			assertEquals(manager.curtainEl.parentElement, null);
		} finally {
			uninstall();
		}
	},
});
