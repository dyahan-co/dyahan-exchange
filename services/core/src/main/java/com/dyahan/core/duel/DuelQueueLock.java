package com.dyahan.core.duel;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "duel_queue_lock")
public class DuelQueueLock {

  @Id
  @Column(nullable = false)
  private Integer id;

  protected DuelQueueLock() {
    // Для JPA.
  }

  public Integer getId() {
    return id;
  }
}
