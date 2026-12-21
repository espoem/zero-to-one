export type TCPState =
  | 'CLOSED'
  | 'LISTEN'
  | 'SYN_SENT'
  | 'SYN_RCVD'
  | 'ESTABLISHED'
  | 'FIN_WAIT_1'
  | 'FIN_WAIT_2'
  | 'CLOSE_WAIT'
  | 'CLOSING'
  | 'LAST_ACK'
  | 'TIME_WAIT';

export class TCPStateMachine {
  private state: TCPState = 'CLOSED';

  getState(): TCPState {
    return this.state;
  }

  // Active Open (Client)
  activeOpen(): void {
    if (this.state !== 'CLOSED') throw new Error(`Cannot activeOpen from ${this.state}`);
    this.state = 'SYN_SENT';
  }

  // Passive Open (Server)
  passiveOpen(): void {
    if (this.state !== 'CLOSED') throw new Error(`Cannot passiveOpen from ${this.state}`);
    this.state = 'LISTEN';
  }

  receiveSYN(): void {
    if (this.state === 'LISTEN') {
      this.state = 'SYN_RCVD';
    } else {
      throw new Error(`Cannot receiveSYN from ${this.state}`);
    }
  }

  receiveSYNACK(): void {
    if (this.state === 'SYN_SENT') {
      this.state = 'ESTABLISHED';
    } else {
      throw new Error(`Cannot receiveSYNACK from ${this.state}`);
    }
  }

  receiveACK(): void {
    switch (this.state) {
      case 'SYN_RCVD':
        this.state = 'ESTABLISHED';
        break;
      case 'FIN_WAIT_1':
        this.state = 'FIN_WAIT_2';
        break;
      case 'CLOSING':
        this.state = 'TIME_WAIT';
        break;
      case 'LAST_ACK':
        this.state = 'CLOSED';
        break;
      default:
        // ACKs in ESTABLISHED keep state unchanged
        break;
    }
  }

  // Active Close (sends FIN)
  activeClose(): void {
    if (this.state === 'ESTABLISHED') {
      this.state = 'FIN_WAIT_1';
    } else {
      throw new Error(`Cannot activeClose from ${this.state}`);
    }
  }

  receiveFIN(): void {
    switch (this.state) {
      case 'ESTABLISHED':
        this.state = 'CLOSE_WAIT'; // Passive close
        break;
      case 'FIN_WAIT_1':
        this.state = 'CLOSING'; // Simultaneous close
        break;
      case 'FIN_WAIT_2':
        this.state = 'TIME_WAIT';
        break;
      default:
        throw new Error(`Unexpected FIN in ${this.state}`);
    }
  }

  passiveCloseAppEnd(): void {
    if (this.state === 'CLOSE_WAIT') {
      this.state = 'LAST_ACK';
    } else {
      throw new Error(`Cannot close from ${this.state}`);
    }
  }

  timeWaitTimeout(): void {
    if (this.state === 'TIME_WAIT') {
      this.state = 'CLOSED';
    } else {
      throw new Error(`Cannot timeout from ${this.state}`);
    }
  }

  rst(): void {
    this.state = 'CLOSED';
  }
}
