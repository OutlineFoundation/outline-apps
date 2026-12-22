/*
  Copyright 2018 The Outline Authors

  Licensed under the Apache License, Version 2.0 (the "License");
  you may not use this file except in compliance with the License.
  You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

  Unless required by applicable law or agreed to in writing, software
  distributed under the License is distributed on an "AS IS" BASIS,
  WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
  See the License for the specific language governing permissions and
  limitations under the License.
*/

import {css, html, LitElement} from 'lit';
import {customElement, property} from 'lit/decorators.js';

import {COMMON_STYLES} from './cloud-install-styles';

/** The space to leave between the help bubble and its position target, for the arrow. */
const MARGIN_PX = 10;

/**
 * A bubble with an arrow that points at the element it gives help about. It is hidden until
 * `show()` is called, and fires `outline-help-bubble-dismissed` when it is hidden again.
 */
@customElement('outline-help-bubble')
export class OutlineHelpBubble extends LitElement {
  /**
   * The side of the bubble to align with the position target: with `bottom` the bubble is above
   * the target, and with `top` it is below it.
   */
  @property({type: String, attribute: 'vertical-align'}) verticalAlign:
    | 'top'
    | 'bottom' = 'top';
  /** The edge of the bubble to align with the same edge of the position target. */
  @property({type: String, attribute: 'horizontal-align'}) horizontalAlign:
    | 'left'
    | 'right' = 'left';

  private positionTarget: Element = null;
  private readonly refit = () => this.fit();

  static get styles() {
    return [
      COMMON_STYLES,
      css`
        :host {
          position: fixed;
          z-index: 100;
        }
        :host([hidden]) {
          display: none;
        }
        ::slotted(md-text-button) {
          --md-sys-color-primary: var(--primary-green);
        }
        .helpContent {
          background-color: #fff;
          color: #000;
          padding: 24px;
          font-size: 14px;
          width: 250px;
          border-radius: 4px;
          box-shadow: 0 8px 10px 0 rgba(0, 0, 0, 0.2);
        }
        .upArrowWrapper,
        .downArrowWrapper,
        .rightArrowWrapper,
        .leftArrowWrapper {
          display: none;
          position: absolute;
          text-align: center;
        }
        :host(.showArrow-up) .upArrowWrapper,
        :host(.showArrow-down) .downArrowWrapper,
        :host(.showArrow-left) .leftArrowWrapper,
        :host(.showArrow-right) .rightArrowWrapper {
          display: block;
        }
        .upArrowWrapper {
          top: -13px;
          width: 100%;
          left: 0px;
        }
        .downArrowWrapper {
          top: 100%;
          width: 100%;
          left: 0px;
          margin-top: -3px;
        }
        .rightArrowWrapper {
          top: 8px;
          left: 100%;
        }
        .leftArrowWrapper {
          top: 8px;
          left: -10px;
        }
        .upArrow,
        .downArrow,
        .rightArrow,
        .leftArrow {
          width: 0px;
          height: 0px;
          display: inline-block;
        }
        .upArrow {
          border-bottom: 10px solid #fff;
          border-left: 10px solid transparent;
          border-right: 10px solid transparent;
        }
        .downArrow {
          border-top: 10px solid #fff;
          border-left: 10px solid transparent;
          border-right: 10px solid transparent;
        }
        .rightArrow {
          border-left: 10px solid #fff;
          border-top: 10px solid transparent;
          border-bottom: 10px solid transparent;
        }
        .leftArrow {
          border-right: 10px solid #fff;
          border-top: 10px solid transparent;
          border-bottom: 10px solid transparent;
        }
        :host(.offset-right) .upArrowWrapper,
        :host(.offset-right) .downArrowWrapper {
          margin-inline-start: 35%;
        }
        :host(.offset-left) .upArrowWrapper,
        :host(.offset-left) .downArrowWrapper {
          margin-inline-start: -35%;
        }
      `,
    ];
  }

  render() {
    return html`
      <div class="rightArrowWrapper"><div class="rightArrow"></div></div>
      <div class="leftArrowWrapper"><div class="leftArrow"></div></div>
      <div class="upArrowWrapper"><div class="upArrow"></div></div>
      <div class="downArrowWrapper"><div class="downArrow"></div></div>
      <div class="helpContent"><slot></slot></div>
    `;
  }

  connectedCallback() {
    super.connectedCallback();
    // Help bubble should default to hidden until show is called.
    if (!this.positionTarget) {
      this.hidden = true;
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.stopRefitting();
  }

  /**
   * Shows the bubble next to `positionTarget`.
   *
   * @param positionTarget The element the bubble gives help about.
   * @param arrowDirection The side of the bubble that has the arrow: up, down, left or right.
   * @param leftOrRightOffset Moves an up or down arrow to the left or the right of the bubble,
   *     e.g. to display an up-pointing arrow on the top right.
   */
  show(
    positionTarget: Element,
    arrowDirection: string,
    leftOrRightOffset: string
  ) {
    this.hidden = false;

    // Set arrow direction.
    this.classList.add('showArrow-' + arrowDirection);

    const isUpOrDown = arrowDirection === 'up' || arrowDirection === 'down';
    if (
      isUpOrDown &&
      (leftOrRightOffset === 'left' || leftOrRightOffset === 'right')
    ) {
      this.classList.add('offset-' + leftOrRightOffset);
    }

    // Position the help bubble.
    this.positionTarget = positionTarget;
    this.fit();

    // Listen to scroll and resize events so the help bubble can reposition if needed.
    window.addEventListener('scroll', this.refit, true);
    window.addEventListener('resize', this.refit);
  }

  hide() {
    if (this.hidden) {
      return;
    }
    this.hidden = true;
    this.stopRefitting();
    this.dispatchEvent(
      new CustomEvent('outline-help-bubble-dismissed', {
        bubbles: true,
        composed: true,
      })
    );
  }

  private stopRefitting() {
    window.removeEventListener('scroll', this.refit, true);
    window.removeEventListener('resize', this.refit);
  }

  /**
   * Positions the bubble next to its position target, without overlapping it and within the
   * window where possible.
   */
  private fit() {
    if (this.hidden || !this.positionTarget) {
      return;
    }
    const target = this.positionTarget.getBoundingClientRect();
    const {width, height} = this.getBoundingClientRect();

    const top =
      this.verticalAlign === 'bottom'
        ? target.top - height - MARGIN_PX
        : target.bottom + MARGIN_PX;
    const left =
      this.horizontalAlign === 'right' ? target.right - width : target.left;

    const maxTop = window.innerHeight - height - MARGIN_PX;
    const maxLeft = window.innerWidth - width - MARGIN_PX;
    this.style.top = `${Math.max(MARGIN_PX, Math.min(top, maxTop))}px`;
    this.style.left = `${Math.max(MARGIN_PX, Math.min(left, maxLeft))}px`;
  }
}
