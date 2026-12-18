package com.gennext.gnspider.employee;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "portal_users")
public class Employee {
    @Id
    @Column(name = "employee_id", nullable = false, length = 32)
    private String employeeId;

    @Column(nullable = false, length = 120)
    private String name;

    // Employee ID is the login identifier. Legacy HR data can contain duplicate emails.
    @Column(nullable = false, length = 190)
    private String email;

    @Column(length = 120)
    private String department;

    @Column(length = 120)
    private String designation;

    @Column(length = 120)
    private String location;

    @Column(name = "password_hash", nullable = false, length = 100)
    private String passwordHash;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 32)
    private UserRole role;

    protected Employee() {}

    public Employee(String employeeId, String name, String email, String passwordHash, UserRole role) {
        this(employeeId, name, email, passwordHash, role, "", "", "");
    }

    public Employee(String employeeId, String name, String email, String passwordHash, UserRole role,
            String department, String designation, String location) {
        this.employeeId = employeeId;
        this.name = name;
        this.email = email;
        this.passwordHash = passwordHash;
        this.role = role;
        this.department = department;
        this.designation = designation;
        this.location = location;
    }

    public String getEmployeeId() { return employeeId; }
    public String getName() { return name; }
    public String getEmail() { return email; }
    public String getDepartment() { return department; }
    public String getDesignation() { return designation; }
    public String getLocation() { return location; }
    public String getPasswordHash() { return passwordHash; }
    public UserRole getRole() { return role; }
    public void setPasswordHash(String passwordHash) { this.passwordHash = passwordHash; }
    public void setRole(UserRole role) { this.role = role; }
}
